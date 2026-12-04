import type { Sustituto } from "../domain/usecases/sustituir-ejercicio.js";
import type { Material } from "../domain/entities/tipos.js";
export interface OpcionesSelector {
    titulo: string;
    subtitulo: string;
    /** null = solo buscador (añadir, o calentamiento). */
    pestanas: {
        misma: Sustituto[];
        cualquiera: Sustituto[];
    } | null;
    buscar: (texto: string) => Sustituto[];
    /** Material marcado hoy, para avisar si un resultado necesita otro. */
    material: Material[];
    textoAccion: string;
}
export declare function abrirSelectorEjercicio(op: OpcionesSelector, alElegir: (s: Sustituto) => void): void;
