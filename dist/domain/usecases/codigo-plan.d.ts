import type { EntrenamientoFijo } from "../entities/entrenamiento-fijo.js";
export declare function codigoEjercicio(id: string): string;
/** Si la línea apunta a un código pendiente y el catálogo ya lo tiene, da el id real. */
export declare function resolverCodigo(ejercicioId: string, idsCatalogo: string[]): string;
export declare function esPendiente(ejercicioId: string): boolean;
/** null si dos ejercicios del catálogo comparten código y este plan usa uno (rarísimo). */
export declare function codificarPlan(nombre: string, f: EntrenamientoFijo, idsCatalogo: string[]): string | null;
export interface PlanDescodificado {
    nombre: string;
    workSec: number;
    restSec: number;
    calentamiento: string[];
    principal: string[];
    circuito?: NonNullable<EntrenamientoFijo["circuito"]>;
}
/** Lee un código. Viene de fuera: todo se comprueba, y lo raro da null. */
export declare function descodificarPlan(codigo: string, idsCatalogo: string[]): PlanDescodificado | null;
