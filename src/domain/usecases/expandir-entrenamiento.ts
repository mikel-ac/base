import type { ConfigSesion, EjercicioAsignado, PlanSesion } from "../entities/configuracion.js";
import type { Ejercicio } from "../entities/ejercicio.js";
import type { EntrenamientoFijo, LineaEntrenamiento } from "../entities/entrenamiento-fijo.js";
import type { Resultado } from "../../core/resultado.js";
import { fallo, ok } from "../../core/resultado.js";
import { varianteParaNivel } from "./filtros.js";
import { uuid } from "../../core/util.js";
import type { Material, Zona } from "../entities/tipos.js";

/**
 * EXPANSIÓN DE UN ENTRENAMIENTO FIJO A UN PlanSesion EJECUTABLE.
 *
 * Función pura. Convierte la lista guardada de referencias (ejercicioId por
 * línea) en un plan que el runner ejecuta igual que cualquier otra sesión.
 * Diferencias con el motor de generación:
 *  - NO elige ejercicios: usa exactamente los que el usuario diseñó, en orden.
 *  - SÍ elige la variante según el nivel ACTUAL (para no congelar el progreso).
 *  - SÍ expande unilaterales (porLados) a dos lados seguidos, como el motor.
 *
 * Robustez: si un ejercicio del entrenamiento ya no está en el catálogo
 * (se borró en el Gestor) o no tiene variante para el nivel/bajo-impacto de
 * hoy, esa línea se OMITE y se informa (omitidos), en vez de romper la sesión.
 */

export interface ExpansionEntrenamiento {
  plan: PlanSesion;
  /** Nombres de ejercicios que estaban guardados pero no se pudieron incluir. */
  omitidos: string[];
}

function expandirBloque(
  lineas: LineaEntrenamiento[],
  porId: Map<string, Ejercicio>,
  nivel: number,
  bajoImpacto: boolean,
  omitidos: string[]
): EjercicioAsignado[] {
  const salida: EjercicioAsignado[] = [];
  for (const linea of lineas) {
    const e = porId.get(linea.ejercicioId);
    if (!e) {
      omitidos.push("(ejercicio eliminado)");
      continue;
    }
    const variante = varianteParaNivel(e, nivel, bajoImpacto);
    if (!variante) {
      omitidos.push(e.nombre);
      continue;
    }
    const asignado: EjercicioAsignado = { ejercicio: e, variante };
    // Unilateral: dos lados seguidos (mismo ejercicio, misma variante).
    if (e.porLados) salida.push(asignado, asignado);
    else salida.push(asignado);
  }
  return salida;
}

/**
 * Construye el plan a partir del entrenamiento fijo y el catálogo vivo.
 * `nivel` y `bajoImpacto` vienen del perfil ACTUAL del usuario.
 */
export function expandirEntrenamiento(
  fijo: EntrenamientoFijo,
  catalogo: Ejercicio[],
  nivel: number,
  bajoImpacto: boolean,
  /** Material y molestias de HOY: no filtran (los ejercicios ya están elegidos),
   *  pero sirven para que "cambiar" en la lista previa ofrezca lo que tienes. */
  hoy: { material?: Material[]; molestias?: Zona[] } = {}
): Resultado<ExpansionEntrenamiento> {
  const porId = new Map(catalogo.map((e) => [e.id, e]));
  const omitidos: string[] = [];

  const calentamiento = expandirBloque(fijo.calentamiento, porId, nivel, bajoImpacto, omitidos);
  const principal = expandirBloque(fijo.principal, porId, nivel, bajoImpacto, omitidos);

  if (principal.length === 0) {
    return fallo(
      "Este entrenamiento no tiene ejercicios utilizables hoy (puede que los borraras del catálogo). Edítalo para añadir alguno."
    );
  }

  // Config mínima coherente para que el runner y el registro del historial
  // funcionen: el bloque principal ya está fijado, así que aquí solo importan
  // los tiempos y unos valores neutros para el resto.
  const durAprox = Math.max(1, Math.round((principal.length * (fijo.workSec + fijo.restSec)) / 60));
  const cfg: ConfigSesion = {
    nivel,
    focus: ["fuerza", "cardio", "movilidad"],
    material: [...(hoy.material ?? [])],
    bajoImpacto,
    molestias: [...(hoy.molestias ?? [])],
    calentamientoMin: calentamiento.length,
    durMin: durAprox,
    workSec: fijo.workSec,
    restSec: fijo.restSec,
  };

  return ok({ plan: { calentamiento, principal, cfg, circuito: fijo.circuito }, omitidos });
}

/**
 * Lo contrario de expandir: convierte una sesión ya generada (y retocada en
 * la lista previa) en un entrenamiento guardable. Los ejercicios por lados,
 * que en la sesión van dos veces seguidas, se guardan como UNA línea (al
 * usarlo se vuelven a desdoblar).
 */
export function planAFijo(plan: PlanSesion): EntrenamientoFijo {
  const lineas = (lista: EjercicioAsignado[]): LineaEntrenamiento[] => {
    const salida: LineaEntrenamiento[] = [];
    for (let i = 0; i < lista.length; i++) {
      const e = lista[i]!.ejercicio;
      salida.push({ lineaId: uuid(), ejercicioId: e.id });
      if (e.porLados && lista[i + 1]?.ejercicio.id === e.id) i++; // salta el 2º lado
    }
    return salida;
  };
  return {
    workSec: plan.cfg.workSec,
    restSec: plan.cfg.restSec,
    calentamiento: lineas(plan.calentamiento),
    principal: lineas(plan.principal),
    ...(plan.circuito ? { circuito: { ...plan.circuito } } : {}),
  };
}
