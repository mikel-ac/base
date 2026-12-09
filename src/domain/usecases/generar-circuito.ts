import type { Ejercicio } from "../entities/ejercicio.js";
import type { Musculo } from "../entities/musculos.js";
import { MUSCULOS_EMPUJE, MUSCULOS_TIRON, MUSCULOS_PIERNA, MUSCULOS_CORE } from "../entities/musculos.js";
import type { ConfigSesion, EjercicioAsignado, PlanSesion } from "../entities/configuracion.js";
import type { Resultado } from "../../core/resultado.js";
import { fallo, ok } from "../../core/resultado.js";
import { esViable, varianteParaNivel } from "./filtros.js";
import { elegirCalentamiento, asignar } from "./generar-sesion.js";
import type { Rng } from "../../core/util.js";
import { barajar } from "../../core/util.js";

/**
 * GENERADOR DE CIRCUITOS.
 *
 * Un circuito es una VUELTA (lista de ejercicios) que se repite N veces, con
 * descanso entre vueltas. A diferencia del generador normal —que reparte
 * ejercicios por patrón a lo largo de toda la sesión— aquí la vuelta se
 * construye con criterio de entrenador:
 *
 *  1. Se elige un ENFOQUE de día (los repartos clásicos: empuje+pierna,
 *     tirón+core, cuerpo entero…) o lo fija el usuario por músculos.
 *  2. Dentro de la vuelta, los ejercicios se ORDENAN alternando grupos para
 *     que no caigan dos seguidos del mismo músculo. Eso es lo que hace que un
 *     circuito "tenga lógica" en vez de parecer aleatorio: mientras trabajas
 *     el tren superior, la pierna descansa, y al revés.
 *  3. Se penaliza repetir músculo dentro de la misma vuelta.
 */

/** Repartos clásicos de un entrenador para trabajo en casa. */
export interface EnfoqueDia {
  id: string;
  nombre: string;
  /** Músculos que protagonizan el día. */
  musculos: readonly Musculo[];
}

export const ENFOQUES_DIA: readonly EnfoqueDia[] = [
  { id: "empuje_pierna", nombre: "Empuje y pierna", musculos: [...MUSCULOS_EMPUJE, ...MUSCULOS_PIERNA] },
  { id: "tiron_core", nombre: "Tirón y core", musculos: [...MUSCULOS_TIRON, ...MUSCULOS_CORE] },
  { id: "tren_superior", nombre: "Tren superior", musculos: [...MUSCULOS_EMPUJE, ...MUSCULOS_TIRON] },
  { id: "pierna_gluteo", nombre: "Pierna y glúteo", musculos: [...MUSCULOS_PIERNA] },
  { id: "cuerpo_entero", nombre: "Cuerpo entero", musculos: [...MUSCULOS_EMPUJE, ...MUSCULOS_TIRON, ...MUSCULOS_PIERNA, ...MUSCULOS_CORE] },
];

export interface ConfigCircuito extends ConfigSesion {
  /** Minutos que dura UNA vuelta. */
  minutosPorVuelta: number;
  /** Cuántas veces se repite la vuelta. */
  vueltas: number;
  /** Descanso entre vueltas, en segundos. */
  descansoVueltaSec: number;
  /** Músculos objetivo. Si va vacío, se toma el enfoque elegido. */
  musculosObjetivo?: Musculo[];
  /** Id del enfoque de día; si no, cuerpo entero. */
  enfoqueId?: string;
  /**
   * Ejercicios a dejar para el final de la cola (p. ej. los de tu última
   * sesión): solo salen si no hay otros de su grupo. Da variedad de un día a
   * otro sin quitar nada.
   */
  evitarIds?: string[];
}

/** ¿A qué grupo grande pertenece un ejercicio? Sirve para alternar. */
function grupoDe(e: Ejercicio): "empuje" | "tiron" | "pierna" | "core" | "otro" {
  const m = e.musculos;
  if (m.some((x) => MUSCULOS_EMPUJE.includes(x))) return "empuje";
  if (m.some((x) => MUSCULOS_TIRON.includes(x))) return "tiron";
  if (m.some((x) => MUSCULOS_PIERNA.includes(x))) return "pierna";
  if (m.some((x) => MUSCULOS_CORE.includes(x))) return "core";
  return "otro";
}

/**
 * Ordena la vuelta alternando grupos musculares.
 * Va cogiendo, de entre los que quedan, el que menos "choque" con el
 * anterior: distinto grupo grande y sin músculos compartidos.
 */
function alternarPorGrupo(elegidos: Ejercicio[]): Ejercicio[] {
  const restantes = [...elegidos];
  const salida: Ejercicio[] = [];
  let anterior: Ejercicio | null = null;

  while (restantes.length > 0) {
    let mejorIdx = 0;
    let mejorPena = Number.POSITIVE_INFINITY;
    for (let i = 0; i < restantes.length; i++) {
      const cand = restantes[i]!;
      let pena = 0;
      if (anterior) {
        if (grupoDe(cand) === grupoDe(anterior)) pena += 2;
        const comparte = cand.musculos.some((m) => anterior!.musculos.includes(m));
        if (comparte) pena += 3;
        if (cand.id === anterior.id) pena += 20; // nunca el mismo dos veces seguidas si se puede
      }
      if (pena < mejorPena) {
        mejorPena = pena;
        mejorIdx = i;
      }
    }
    const elegido = restantes.splice(mejorIdx, 1)[0]!;
    salida.push(elegido);
    anterior = elegido;
  }
  return salida;
}

/** Cuántos ejercicios caben en una vuelta según su duración. */
export function ejerciciosPorVuelta(minutos: number, workSec: number, restSec: number): number {
  const porEjercicio = workSec + restSec;
  return Math.max(3, Math.round((minutos * 60) / porEjercicio));
}

export function generarCircuito(
  catalogo: Ejercicio[],
  cfg: ConfigCircuito,
  rng: Rng
): Resultado<PlanSesion & { vueltas: number; descansoVueltaSec: number; porVuelta: number }> {
  const enfoque = ENFOQUES_DIA.find((e) => e.id === cfg.enfoqueId);
  const objetivo: readonly Musculo[] =
    cfg.musculosObjetivo && cfg.musculosObjetivo.length > 0
      ? cfg.musculosObjetivo
      : (enfoque?.musculos ?? ENFOQUES_DIA[4]!.musculos);

  // Pool viable: cumple material, molestias y nivel, toca algún músculo
  // objetivo y es trabajo de verdad. Los de movilidad y calentamiento quedan
  // FUERA de la vuelta: un estiramiento en mitad de un circuito de fuerza
  // rompe el ritmo (y era justo lo que hacía parecer aleatorio el resultado).
  const pool = catalogo.filter(
    (e) =>
      esViable(e, cfg) &&
      e.tipo !== "movilidad" &&
      e.tipo !== "calentamiento" &&
      e.musculos.some((m) => objetivo.includes(m))
  );
  if (pool.length < 3) {
    return fallo(
      "No hay suficientes ejercicios para ese enfoque con el material que has marcado. Prueba con otro enfoque o añade material."
    );
  }

  // La serie SIEMPRE tiene los huecos que caben en sus minutos. Si la zona
  // tiene menos ejercicios, más abajo se completan repitiendo alguno.
  const porVuelta = ejerciciosPorVuelta(cfg.minutosPorVuelta, cfg.workSec, cfg.restSec);

  // Selección: recorremos los grupos grandes por turnos para que la vuelta
  // quede repartida, en vez de coger 6 de core porque hay más en el catálogo.
  const porGrupo = new Map<string, Ejercicio[]>();
  for (const e of pool) {
    const g = grupoDe(e);
    if (!porGrupo.has(g)) porGrupo.set(g, []);
    porGrupo.get(g)!.push(e);
  }
  const evitar = new Set(cfg.evitarIds ?? []);
  for (const [g, lista] of porGrupo) {
    const barajada = barajar(lista, rng);
    // Primero los que no hiciste la última vez; los repetidos, al final.
    porGrupo.set(g, [...barajada.filter((e) => !evitar.has(e.id)), ...barajada.filter((e) => evitar.has(e.id))]);
  }

  // Reparto por turnos entre grupos: así la vuelta queda equilibrada en vez
  // de llenarse de core solo porque el catálogo tiene más ejercicios de core.
  const grupos = [...porGrupo.keys()];
  const elegidos: Ejercicio[] = [];
  // Huecos ocupados de la vuelta. Un ejercicio por lados (plancha lateral,
  // zancada…) ocupa DOS huecos: se hace un lado y luego el otro, cada uno con
  // su intervalo completo. Así una vuelta de 10 min sigue durando 10 min.
  let huecos = 0;
  let turno = 0;
  while (huecos < porVuelta && grupos.length > 0) {
    const idx = turno % grupos.length;
    const lista = porGrupo.get(grupos[idx]!)!;
    const siguiente = lista.shift();
    if (siguiente) {
      // Seguro contra nombres repetidos: si el catálogo tiene duplicados (por
      // haber dado de alta a mano uno que ya venía de fábrica), no queremos el
      // mismo ejercicio dos veces en la misma vuelta.
      const yaEsta = elegidos.some(
        (x) => x.nombre.trim().toLowerCase() === siguiente.nombre.trim().toLowerCase()
      );
      const necesita = siguiente.porLados ? 2 : 1;
      const cabe = huecos + necesita <= porVuelta || elegidos.length === 0;
      if (!yaEsta && cabe) {
        elegidos.push(siguiente);
        huecos += necesita;
        turno++;
      }
    }
    // Grupo agotado: sale del reparto (sin avanzar turno, para no saltarse
    // al siguiente grupo al recolocarse los índices).
    if (lista.length === 0) grupos.splice(idx, 1);
  }

  // Completar repitiendo: si la zona no da para llenar la serie, se vuelve a
  // recorrer el pool (barajado, alternando grupos) hasta llenar los huecos.
  // El orden de abajo procura que dos iguales no queden seguidos.
  if (huecos < porVuelta) {
    const relleno = barajar(pool, rng);
    let k = 0;
    let vueltasSinMeter = 0;
    while (huecos < porVuelta && vueltasSinMeter < 2) {
      const cand = relleno[k % relleno.length]!;
      const necesita = cand.porLados ? 2 : 1;
      if (huecos + necesita <= porVuelta) {
        elegidos.push(cand);
        huecos += necesita;
        vueltasSinMeter = 0;
      }
      k++;
      if (k % relleno.length === 0) vueltasSinMeter++;
    }
  }

  const ordenados = alternarPorGrupo(elegidos);
  const asignados: EjercicioAsignado[] = [];
  for (const e of ordenados) {
    const variante = varianteParaNivel(e, cfg.nivel, cfg.bajoImpacto);
    if (!variante) continue;
    // Por lados: dos pasos seguidos (lado 1 y lado 2), igual que en la sesión corrida.
    asignados.push({ ejercicio: e, variante });
    if (e.porLados) asignados.push({ ejercicio: e, variante });
  }
  if (asignados.length === 0) return fallo("No se pudo montar el circuito con esa configuración.");

  // El calentamiento se arma exactamente igual que en una sesión normal: no
  // hay motivo para que un circuito lo trate distinto, y dejarlo vacío (como
  // ocurría antes) hacía que la app se saltara el calentamiento entero, sin
  // avisar, tanto en la previsualización como al entrenar.
  const calentamiento: EjercicioAsignado[] = elegirCalentamiento(catalogo, cfg, rng).map((e) => asignar(e, cfg));

  return ok({
    cfg,
    calentamiento,
    principal: asignados,
    vueltas: cfg.vueltas,
    descansoVueltaSec: cfg.descansoVueltaSec,
    porVuelta: asignados.length,
  });
}

/** Opciones de una sesión por SERIES (lo que en la interfaz se llama "series"). */
export interface OpcionesSeries {
  modo: "tiempo" | "repeticiones";
  repeticiones?: number;
}

/**
 * Plan listo para ejecutar de una sesión por series: genera la vuelta y le
 * pega los datos de circuito (vueltas, descanso, modo). Es la única puerta
 * para crear series, de modo que "Otra lista" regenera exactamente lo mismo.
 */
export function generarPlanSeries(
  catalogo: Ejercicio[],
  cfg: ConfigCircuito,
  opciones: OpcionesSeries,
  rng: Rng
): Resultado<PlanSesion> {
  const res = generarCircuito(catalogo, { ...cfg, durMin: cfg.minutosPorVuelta * cfg.vueltas }, rng);
  if (!res.ok) return res;
  // Red de seguridad: la serie SIEMPRE trae los ejercicios que caben en sus
  // minutos. Si por lo que sea faltara alguno, se completa repitiendo.
  const objetivo = ejerciciosPorVuelta(cfg.minutosPorVuelta, cfg.workSec, cfg.restSec);
  const principal = [...res.valor.principal];
  const simples = res.valor.principal.filter((a) => !a.ejercicio.porLados);
  for (let i = 0; principal.length < objetivo && simples.length > 0; i++) {
    const cand = simples[i % simples.length]!;
    if (principal[principal.length - 1]?.ejercicio.id === cand.ejercicio.id && simples.length > 1) continue;
    principal.push(cand);
    if (i > objetivo * 4) break;
  }
  return ok({
    cfg: res.valor.cfg,
    calentamiento: res.valor.calentamiento,
    principal,
    circuito: {
      vueltas: cfg.vueltas,
      descansoVueltaSec: cfg.descansoVueltaSec,
      modo: opciones.modo,
      ...(opciones.modo === "repeticiones" ? { repeticiones: opciones.repeticiones ?? 12 } : {}),
      ...(cfg.enfoqueId ? { enfoqueId: cfg.enfoqueId } : {}),
      minutosPorVuelta: cfg.minutosPorVuelta,
    },
  });
}
