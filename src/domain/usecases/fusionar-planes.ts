import type { EntrenamientoFijo } from "../entities/entrenamiento-fijo.js";
import type { PlanGuardado } from "../entities/plan-guardado.js";

/**
 * FUSIÓN DE PLANES ENTRE DISPOSITIVOS (funciones puras).
 * Gana la versión más reciente de cada plan. Los borrados viajan como una
 * marca (`borrado`), no como una ausencia: si no, el plan borrado volvía a
 * bajar de la nube en la siguiente sincronización.
 */
export function selloPlan(p: PlanGuardado): number {
  return Math.max(p.actualizadoEn ?? 0, p.creadoEn ?? 0);
}

export function fusionarPlanes(
  locales: PlanGuardado[],
  remotos: PlanGuardado[]
): { bajar: PlanGuardado[]; subir: PlanGuardado[] } {
  const l = new Map(locales.map((p) => [p.id, p]));
  const r = new Map(remotos.map((p) => [p.id, p]));
  return {
    bajar: remotos.filter((p) => { const x = l.get(p.id); return !x || selloPlan(p) > selloPlan(x); }),
    subir: locales.filter((p) => { const x = r.get(p.id); return !x || selloPlan(p) > selloPlan(x); }),
  };
}

/** Planes preparados fuera de la app para la cuenta dueña (planes-parche.json). */
export interface ParchePlanes {
  /** Se retiran los planes creados o editados por última vez hasta este momento. */
  retirarHasta: number;
  planes: { id: string; nombre: string; fijo: EntrenamientoFijo }[];
}

/**
 * Qué planes hay que guardar para aplicar el parche. Se puede llamar siempre:
 * lo ya retirado no se toca, y un plan del parche que ya existe (aunque lo
 * hayas editado o borrado) se respeta.
 */
export function cambiosDeParche(
  actuales: PlanGuardado[],
  parche: ParchePlanes,
  usuarioId: string,
  ahora: number
): PlanGuardado[] {
  const delParche = new Set(parche.planes.map((p) => p.id));
  const existentes = new Set(actuales.map((p) => p.id));
  const retirados = actuales
    .filter((p) => !p.borrado && !delParche.has(p.id) && selloPlan(p) <= parche.retirarHasta)
    .map((p) => ({ ...p, borrado: true, actualizadoEn: ahora }));
  const nuevos = parche.planes
    .filter((p) => !existentes.has(p.id))
    .map((p): PlanGuardado => {
      const ts = parche.retirarHasta + 1 + parche.planes.indexOf(p); // conserva el orden
      return { id: p.id, usuarioId, nombre: p.nombre, fijo: p.fijo, creadoEn: ts, actualizadoEn: ts };
    });
  return [...retirados, ...nuevos];
}
