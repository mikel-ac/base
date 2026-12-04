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
  creadoEn: number; // timestamp ms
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

export const HABITUAL_POR_DEFECTO: EntrenoHabitual = {
  enfoqueId: "cuerpo_entero",
  series: 3,
  minutosPorSerie: 10,
  calentamientoMin: 5,
  workSec: 40,
  restSec: 20,
  descansoSerieSec: 60,
  modo: "tiempo",
  repeticiones: 12,
};

/** El habitual del usuario, completado con valores por defecto. */
export function habitualDe(u: Usuario): EntrenoHabitual {
  return { ...HABITUAL_POR_DEFECTO, ...(u.habitual ?? {}) };
}
