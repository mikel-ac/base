import type { Material, Zona } from "./tipos.js";
/** Perfil local. Un dispositivo tiene al menos uno; puede haber varios si se comparte. */
export interface Usuario {
    id: string;
    nombre: string;
    /** Nivel continuo de intensidad, 1.0–3.0 (§7). Elige las variantes. */
    nivel: number;
    /** Sesiones/semana como guía amable, no obligación. */
    objetivoSemanal: number;
    /** Zonas a excluir SIEMPRE (se unen con las molestias puntuales del día). */
    molestiasPermanentes: Zona[];
    /** Material que suele tener disponible (precarga el configurador). */
    materialPorDefecto: Material[];
    onboardingHecho: boolean;
    creadoEn: number;
    /** Tu entrenamiento de siempre (el botón grande de Inicio). Se edita en Ajustes. */
    habitual?: EntrenoHabitual;
    /** Ids de ejercicios que no quieres que salgan al generar (ocultos, no borrados). */
    ocultos?: string[];
    /** Última modificación del perfil (para sincronizar: gana el más reciente). */
    actualizadoEn?: number;
}
/** El entrenamiento por series de siempre: lo que sale en grande en Inicio. */
export interface EntrenoHabitual {
    /** Id de ENFOQUES_DIA (cuerpo entero, pierna y glúteo…). */
    enfoqueId: string;
    series: number;
    minutosPorSerie: number;
    calentamientoMin: number;
    workSec: number;
    restSec: number;
    /** Descanso entre series, en segundos. */
    descansoSerieSec: number;
    modo: "tiempo" | "repeticiones";
    repeticiones: number;
}
export declare const HABITUAL_POR_DEFECTO: EntrenoHabitual;
/** El habitual del usuario, completado con valores por defecto. */
export declare function habitualDe(u: Usuario): EntrenoHabitual;
