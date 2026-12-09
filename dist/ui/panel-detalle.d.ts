import type { PlanSesion } from "../domain/entities/configuracion.js";
import type { Ejercicio } from "../domain/entities/ejercicio.js";
import type { Resultado } from "../core/resultado.js";
import type { EntrenamientoFijo } from "../domain/entities/entrenamiento-fijo.js";
interface Borrador {
    plan: PlanSesion;
    titulo: string;
    /** Cómo regenerar: series, sesión corrida o no se ofrece. */
    regen: "series" | "corrida" | "no";
    conGuardar: boolean;
    ts: number;
}
declare function borrarBorrador(): void;
/** Borrador pendiente (de menos de 2 días), o null. */
export declare function leerBorradorLista(): Borrador | null;
export { borrarBorrador as descartarBorradorLista };
/**
 * Vuelve a abrir la lista que estabas ajustando. Los ejercicios se toman del
 * catálogo actual (por si cambiaron); los que ya no existan se quedan como estaban.
 */
export declare function reabrirBorradorLista(catalogo: Ejercicio[], b: Borrador, alEmpezar: (plan: PlanSesion) => void, guardarComoPlan?: (nombre: string, fijo: EntrenamientoFijo) => Promise<void>): void;
/**
 * LISTA PREVIA de una sesión generada (antes de empezar). Aquí se ajusta:
 *   - tocar el nombre → ficha del ejercicio con su vídeo,
 *   - ⟳ → cambiarlo (misma zona, cualquier zona o buscando por nombre),
 *   - ✕ → quitarlo (bloque principal),
 *   - "+ Añadir un ejercicio" → buscar uno concreto y meterlo,
 *   - "Otra lista" → generar de nuevo, Empezar → al entrenamiento.
 * Los ejercicios por lados (plancha lateral…) van en pareja: se cambian,
 * quitan y añaden siempre los dos lados juntos.
 * Todo es en memoria: si cierras sin empezar, no se guarda nada.
 */
export declare function mostrarDetallePlan(catalogo: Ejercicio[], planInicial: PlanSesion, titulo: string, alEmpezar: (plan: PlanSesion) => void, 
/**
 * Cómo hacer "Otra lista". Sin indicar: sesión corrida con la misma
 * configuración. null: no se ofrece (entrenamientos a medida, cuyos
 * ejercicios los eligió el usuario). Las series pasan su propio generador
 * para que la lista nueva siga siendo de series.
 */
regenerar?: (() => Resultado<PlanSesion>) | null, 
/** Si se da, aparece "Guardar como plan" (la lista tal cual, con tus cambios). */
guardarComoPlan?: (nombre: string, fijo: EntrenamientoFijo) => Promise<void>): void;
