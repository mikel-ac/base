import type { Musculo } from "../entities/musculos.js";
export interface Inferencia {
    musculos: Musculo[];
    /** true si el nombre se reconoció como movilidad/estiramiento (sin músculos a propósito). */
    esMovilidad: boolean;
    /** true si ninguna regla encajó: hay que repasarlo a mano. */
    sinReconocer: boolean;
}
/** Deduce los músculos de un ejercicio por su nombre. */
export declare function inferirMusculos(nombre: string): Inferencia;
