import type { Ejercicio } from "../entities/ejercicio.js";
import type { Musculo } from "../entities/musculos.js";
import type { ConfigSesion, PlanSesion } from "../entities/configuracion.js";
import type { Resultado } from "../../core/resultado.js";
import type { Rng } from "../../core/util.js";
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
export declare const ENFOQUES_DIA: readonly EnfoqueDia[];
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
/** Cuántos ejercicios caben en una vuelta según su duración. */
export declare function ejerciciosPorVuelta(minutos: number, workSec: number, restSec: number): number;
export declare function generarCircuito(catalogo: Ejercicio[], cfg: ConfigCircuito, rng: Rng): Resultado<PlanSesion & {
    vueltas: number;
    descansoVueltaSec: number;
    porVuelta: number;
}>;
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
export declare function generarPlanSeries(catalogo: Ejercicio[], cfg: ConfigCircuito, opciones: OpcionesSeries, rng: Rng): Resultado<PlanSesion>;
