/**
 * Tipos básicos compartidos por todo el dominio.
 * Son la "lengua común" de la app: cualquier capa los entiende.
 *
 * NOTA: los valores de Material siguen el catálogo JSON real
 * ("tabla", "bici"), que manda sobre el texto del PRD
 * ("tabla_inclinada", "bici_estatica").
 */

export type Tipo = "fuerza" | "cardio" | "movilidad" | "calentamiento";

export type Patron =
  | "empuje"
  | "tiron"
  | "pierna"
  | "core"
  | "cardio"
  | "movilidad"
  | "calentamiento";

export type Material =
  | "banda"
  | "goma_mangos"
  | "tabla"
  | "esterilla"
  | "eliptica"
  | "bici";

export type Zona =
  | "hombro"
  | "muneca"
  | "codo"
  | "rodilla"
  | "tobillo"
  | "gemelo"
  | "lumbar"
  | "cuello";

export type Impacto = "bajo" | "medio" | "alto";

export type Valoracion = "facil" | "en_su_punto" | "dura";

/** Los tres enfoques que el usuario puede activar (el calentamiento va aparte). */
export const TIPOS_ENFOQUE: readonly Tipo[] = ["fuerza", "cardio", "movilidad"];

/** Patrones que participan en la rotación de la sugerencia del día. */
export const PATRONES_ROTABLES: readonly Patron[] = [
  "empuje",
  "tiron",
  "pierna",
  "core",
  "cardio",
  "movilidad",
];

/** Límites del nivel continuo de intensidad (§7 del PRD). */
export const NIVEL_MIN = 1.0;
export const NIVEL_MAX = 3.0;
export const NIVEL_POR_DEFECTO = 2.0;

/**
 * Un medio de la galería de un ejercicio: o una imagen externa (src),
 * o un dibujo SVG embebido, o solo una etiqueta (marcador).
 */
export interface Media {
  label: string;
  src?: string;
  svg?: string;
  credit?: string;
}

/** Listas para validación en runtime (el seed las usa para comprobar el JSON). */
export const TODOS_TIPOS: readonly Tipo[] = ["fuerza", "cardio", "movilidad", "calentamiento"];
export const TODOS_PATRONES: readonly Patron[] = ["empuje", "tiron", "pierna", "core", "cardio", "movilidad", "calentamiento"];
export const TODOS_MATERIALES: readonly Material[] = ["banda", "goma_mangos", "tabla", "esterilla", "eliptica", "bici"];

/** Etiqueta legible de cada material (para chips y filtros). */
export const MATERIAL_ETIQUETA: Record<Material, string> = {
  banda: "Banda",
  goma_mangos: "Gomas con mangos",
  tabla: "Tabla",
  esterilla: "Esterilla",
  eliptica: "Elíptica",
  bici: "Bici",
};
/**
 * Material tal como se ofrece en la interfaz. "Banda" y "Gomas con mangos"
 * son, para el uso real, la misma cosa: se muestran como un único "Gomas"
 * que marca o desmarca los dos a la vez. Por dentro siguen existiendo los dos
 * valores, para no tocar ejercicios, planes ni sincronización.
 */
export interface MaterialUI { id: string; nombre: string; materiales: Material[] }
export const MATERIALES_UI: readonly MaterialUI[] = [
  { id: "esterilla", nombre: "Esterilla", materiales: ["esterilla"] },
  { id: "gomas", nombre: "Gomas", materiales: ["banda", "goma_mangos"] },
  { id: "tabla", nombre: "Tabla", materiales: ["tabla"] },
  { id: "eliptica", nombre: "Elíptica", materiales: ["eliptica"] },
  { id: "bici", nombre: "Bici", materiales: ["bici"] },
];
/** ¿Está marcado ese material de interfaz? (alguno de sus valores internos) */
export function materialUIActivo(m: MaterialUI, lista: readonly Material[]): boolean {
  return m.materiales.some((x) => lista.includes(x));
}
/** Marca o desmarca un material de interfaz (todos sus valores internos). */
export function alternarMaterialUI(m: MaterialUI, lista: readonly Material[]): Material[] {
  return materialUIActivo(m, lista)
    ? lista.filter((x) => !m.materiales.includes(x))
    : [...lista, ...m.materiales.filter((x) => !lista.includes(x))];
}
/** Texto legible de una lista de material, ya agrupado ("Esterilla, Gomas"). */
export function textoMaterial(lista: readonly Material[]): string {
  return MATERIALES_UI.filter((m) => materialUIActivo(m, lista)).map((m) => m.nombre).join(", ");
}

export const TODAS_ZONAS: readonly Zona[] = ["hombro", "muneca", "codo", "rodilla", "tobillo", "gemelo", "lumbar", "cuello"];
export const TODOS_IMPACTOS: readonly Impacto[] = ["bajo", "medio", "alto"];

/** Zona de trabajo del ejercicio (para filtrar y para sustituir por zona).
 *  Es editable por el usuario en el Gestor; si no la fija, se deriva del patrón. */
export type ZonaTrabajo = "tren_superior" | "core" | "pierna_gluteo" | "global" | "movilidad";
export const ZONAS_TRABAJO: readonly ZonaTrabajo[] = ["tren_superior", "core", "pierna_gluteo", "movilidad", "global"];
export const ZONA_TRABAJO_ETIQUETA: Record<ZonaTrabajo, string> = {
  tren_superior: "Tren superior",
  core: "Core",
  pierna_gluteo: "Pierna y glúteo",
  movilidad: "Movilidad",
  global: "Global",
};
