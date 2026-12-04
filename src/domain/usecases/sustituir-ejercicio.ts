import type { Ejercicio, Variante } from "../entities/ejercicio.js";
import type { Material, Zona } from "../entities/tipos.js";
import { materialOk, sinMolestias, varianteParaNivel } from "./filtros.js";

/**
 * SUSTITUCIÓN AUTOMÁTICA DE UN EJERCICIO.
 *
 * Dado un ejercicio que el usuario quiere cambiar en la previsualización,
 * elige otro EQUIVALENTE al toque (sin abrir lista). "Equivalente" =
 * mismo patrón de movimiento (empuje, tirón, pierna, core…) para que el
 * entrenamiento conserve su intención, viable con el material disponible,
 * que respete las molestias, que tenga una variante para el nivel actual, y
 * que NO esté ya en la sesión (para no duplicar sin querer).
 *
 * Si no hay ningún candidato del mismo patrón, se relaja a mismo TIPO
 * (fuerza/cardio/movilidad). Si aun así no hay nada, devuelve null y quien
 * llama avisa de que no encontró alternativa.
 *
 * Es una función pura: recibe todo lo que necesita y no toca estado externo.
 */

export interface ContextoSustitucion {
  catalogo: Ejercicio[];
  /** IDs de ejercicios ya presentes en la sesión (para no repetir). */
  usados: string[];
  nivel: number;
  material: Material[];
  molestias: Zona[];
  bajoImpacto: boolean;
}

export interface Sustituto {
  ejercicio: Ejercicio;
  variante: Variante;
}

function candidatos(
  actual: Ejercicio,
  ctx: ContextoSustitucion,
  mismoPatron: boolean
): Ejercicio[] {
  const usados = new Set(ctx.usados);
  // Preferimos NO repetir lo que ya está en la sesión, pero como una sesión
  // puede repetir los mismos ejercicios varias veces (el catálogo viable para
  // un foco es pequeño), no podemos excluirlos todos o no quedaría ninguno.
  // Estrategia: primero probamos con candidatos "frescos" (no usados); si no
  // hay, permitimos también los ya presentes. Lo único que nunca ofrecemos es
  // el ejercicio idéntico al que se está sustituyendo.
  const base = ctx.catalogo.filter((e) => {
    if (e.id === actual.id) return false;
    if (e.tipo !== actual.tipo) return false;
    if (mismoPatron && e.patron !== actual.patron) return false;
    if (!materialOk(e, ctx.material)) return false;
    if (!sinMolestias(e, ctx.molestias)) return false;
    return varianteParaNivel(e, ctx.nivel, ctx.bajoImpacto) !== null;
  });
  const frescos = base.filter((e) => !usados.has(e.id));
  const repetidos = base.filter((e) => usados.has(e.id));
  // Frescos primero (no repiten sesión), luego los ya presentes como relleno.
  // Así siempre hay variedad para ofrecer 3, sin quedarnos en seco.
  return [...frescos, ...repetidos];
}

/**
 * CANDIDATOS ORDENADOS para sustituir (para la UI de "elige uno de 3").
 *
 * Devuelve TODOS los candidatos viables, ordenados por cercanía:
 *   1º los del mismo patrón de movimiento (equivalencia fuerte),
 *   2º los del mismo tipo pero distinto patrón (algo más lejanos).
 * Nunca falla salvo catálogo casi vacío: si no hay equivalentes exactos,
 * ofrece los "no muy lejanos". Quien llama enseña de 3 en 3 y pagina.
 */
export function candidatosSustitucion(
  actual: Ejercicio,
  ctx: ContextoSustitucion
): Sustituto[] {
  const cercanos = candidatos(actual, ctx, true);
  const lejanos = candidatos(actual, ctx, false);
  // Une cercanos (mismo patrón) primero y luego los del mismo tipo, sin repetir.
  const vistos = new Set<string>();
  const ordenados: Ejercicio[] = [];
  for (const e of [...cercanos, ...lejanos]) {
    if (vistos.has(e.id)) continue;
    vistos.add(e.id);
    ordenados.push(e);
  }
  return ordenados
    .map((e) => {
      const variante = varianteParaNivel(e, ctx.nivel, ctx.bajoImpacto);
      return variante ? { ejercicio: e, variante } : null;
    })
    .filter((x): x is Sustituto => x !== null);
}

/** Reparte una lista alternando patrones (empuje, pierna, core…), para que
 *  las primeras opciones no sean todas de la misma zona. */
function alternarPatrones(lista: Ejercicio[]): Ejercicio[] {
  const grupos = new Map<string, Ejercicio[]>();
  for (const e of lista) {
    const g = grupos.get(e.patron) ?? [];
    g.push(e);
    grupos.set(e.patron, g);
  }
  const salida: Ejercicio[] = [];
  let quedan = true;
  while (quedan) {
    quedan = false;
    for (const g of grupos.values()) {
      const e = g.shift();
      if (e) { salida.push(e); quedan = true; }
    }
  }
  return salida;
}

/**
 * CANDIDATOS DE CUALQUIER ZONA: ejercicios de trabajo (no calentamiento ni
 * movilidad) de OTRO patrón que el actual, viables con el material y las
 * molestias, alternando zonas. Frescos primero.
 */
export function candidatosCualquierZona(actual: Ejercicio, ctx: ContextoSustitucion): Sustituto[] {
  const usados = new Set(ctx.usados);
  const base = ctx.catalogo.filter(
    (e) =>
      e.id !== actual.id &&
      e.patron !== actual.patron &&
      e.tipo !== "calentamiento" &&
      e.tipo !== "movilidad" &&
      materialOk(e, ctx.material) &&
      sinMolestias(e, ctx.molestias) &&
      varianteParaNivel(e, ctx.nivel, ctx.bajoImpacto) !== null
  );
  const orden = [
    ...alternarPatrones(base.filter((e) => !usados.has(e.id))),
    ...alternarPatrones(base.filter((e) => usados.has(e.id))),
  ];
  return orden.map((e) => ({ ejercicio: e, variante: varianteParaNivel(e, ctx.nivel, ctx.bajoImpacto)! }));
}

/** Quita tildes y pasa a minúsculas, para buscar sin preocuparse de acentos. */
export function normalizarTexto(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * BÚSQUEDA POR NOMBRE (para cambiar o añadir uno concreto). Al ser una
 * elección explícita, NO filtra por material: si buscas "curl" sale aunque
 * hoy no hayas marcado gomas (la interfaz avisa de que lo necesita). Sí
 * respeta las molestias. `bloque` decide qué tipos se ofrecen.
 */
export function buscarEjercicios(
  texto: string,
  ctx: ContextoSustitucion,
  bloque: "calentamiento" | "principal",
  excluirId?: string
): Sustituto[] {
  const q = normalizarTexto(texto.trim());
  const usados = new Set(ctx.usados);
  const encaja = (e: Ejercicio) =>
    bloque === "calentamiento" ? e.tipo === "calentamiento" || e.tipo === "movilidad" : e.tipo !== "calentamiento";
  const lista = ctx.catalogo
    .filter((e) => e.id !== excluirId && encaja(e) && sinMolestias(e, ctx.molestias))
    .filter((e) => q === "" || normalizarTexto(e.nombre).includes(q))
    .sort((a, b) => {
      // Primero los que empiezan por lo buscado, luego los que hay material, luego no repetidos.
      const pa = normalizarTexto(a.nombre).startsWith(q) ? 0 : 1;
      const pb = normalizarTexto(b.nombre).startsWith(q) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      const ma = materialOk(a, ctx.material) ? 0 : 1;
      const mb = materialOk(b, ctx.material) ? 0 : 1;
      if (ma !== mb) return ma - mb;
      const ua = usados.has(a.id) ? 1 : 0;
      const ub = usados.has(b.id) ? 1 : 0;
      if (ua !== ub) return ua - ub;
      return a.nombre.localeCompare(b.nombre, "es");
    });
  return lista
    .map((e) => {
      const v = varianteParaNivel(e, ctx.nivel, ctx.bajoImpacto) ?? e.variantes[0] ?? null;
      return v ? { ejercicio: e, variante: v } : null;
    })
    .filter((x): x is Sustituto => x !== null);
}
