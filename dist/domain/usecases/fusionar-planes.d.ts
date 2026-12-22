import type { EntrenamientoFijo } from "../entities/entrenamiento-fijo.js";
import type { PlanGuardado } from "../entities/plan-guardado.js";
/**
 * FUSIÓN DE PLANES ENTRE DISPOSITIVOS (funciones puras).
 * Gana la versión más reciente de cada plan. Los borrados viajan como una
 * marca (`borrado`), no como una ausencia: si no, el plan borrado volvía a
 * bajar de la nube en la siguiente sincronización.
 */
export declare function selloPlan(p: PlanGuardado): number;
export declare function fusionarPlanes(locales: PlanGuardado[], remotos: PlanGuardado[]): {
    bajar: PlanGuardado[];
    subir: PlanGuardado[];
};
/** Planes preparados fuera de la app para la cuenta dueña (planes-parche.json). */
export interface ParchePlanes {
    /** Se retiran los planes creados o editados por última vez hasta este momento. */
    retirarHasta: number;
    planes: {
        id: string;
        nombre: string;
        fijo: EntrenamientoFijo;
    }[];
}
/**
 * Qué planes hay que guardar para aplicar el parche. Se puede llamar siempre:
 * lo ya retirado no se toca, y un plan del parche que ya existe (aunque lo
 * hayas editado o borrado) se respeta.
 */
export declare function cambiosDeParche(actuales: PlanGuardado[], parche: ParchePlanes, usuarioId: string, ahora: number): PlanGuardado[];
