import type { EntrenamientoFijo } from "../domain/entities/entrenamiento-fijo.js";
import type { PlanGuardado } from "../domain/entities/plan-guardado.js";
import type { Ejercicio } from "../domain/entities/ejercicio.js";
import type { App } from "../app.js";
/** Enlace para compartir este entrenamiento. */
export declare function enlacePlan(plan: PlanGuardado & {
    fijo: EntrenamientoFijo;
}, autor?: string): string;
/** Abre el menú de compartir del móvil (WhatsApp, etc.) o, si no hay, WhatsApp web. */
export declare function compartirPlan(plan: PlanGuardado & {
    fijo: EntrenamientoFijo;
}, autor?: string): Promise<void>;
/**
 * Si la app se abrió desde un enlace de entrenamiento, pregunta si guardarlo
 * en Planes. Devuelve true si se guardó (para llevar a Planes).
 */
export declare function importarDesdeEnlace(app: App, catalogo: Ejercicio[]): Promise<boolean>;
