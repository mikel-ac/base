/**
 * MÚSCULOS (vocabulario canónico).
 *
 * El catálogo semilla ya traía un campo `muscles` por ejercicio, pero con
 * texto libre y 26 etiquetas solapadas ("core", "core anterior", "abdomen
 * bajo", "oblicuos"…). Aquí se fija el vocabulario de doce grupos que usa la
 * app y la tabla que traduce las etiquetas originales a ese vocabulario.
 *
 * Se usa para construir circuitos con lógica: agrupar por empuje/tirón/pierna
 * y, dentro de eso, evitar machacar el mismo grupo dos ejercicios seguidos.
 */

export type Musculo =
  | "pecho"
  | "espalda"
  | "hombro"
  | "biceps"
  | "triceps"
  | "cuadriceps"
  | "isquios"
  | "gluteo"
  | "gemelo"
  | "abdomen"
  | "lumbar"
  | "aductores";

export const MUSCULOS: readonly Musculo[] = [
  "pecho", "espalda", "hombro", "biceps", "triceps",
  "cuadriceps", "isquios", "gluteo", "gemelo",
  "abdomen", "lumbar", "aductores",
];

export const MUSCULO_ETIQUETA: Record<Musculo, string> = {
  pecho: "Pecho",
  espalda: "Espalda",
  hombro: "Hombro",
  biceps: "Bíceps",
  triceps: "Tríceps",
  cuadriceps: "Cuádriceps",
  isquios: "Isquiosurales",
  gluteo: "Glúteo",
  gemelo: "Gemelo",
  abdomen: "Abdomen",
  lumbar: "Lumbar",
  aductores: "Aductores",
};

/** Grupos grandes, para repartir los días de forma equilibrada. */
export const MUSCULOS_EMPUJE: readonly Musculo[] = ["pecho", "hombro", "triceps"];
export const MUSCULOS_TIRON: readonly Musculo[] = ["espalda", "biceps"];
export const MUSCULOS_PIERNA: readonly Musculo[] = ["cuadriceps", "isquios", "gluteo", "gemelo", "aductores"];
export const MUSCULOS_CORE: readonly Musculo[] = ["abdomen", "lumbar"];

/**
 * Traduce las etiquetas originales del catálogo al vocabulario canónico.
 * Lo que no aparece aquí (zonas de movilidad como "cadera" o "columna", o
 * genéricos como "cuerpo completo") se descarta a propósito: no son grupos
 * musculares y ensuciarían el reparto del circuito.
 */
const EQUIVALENCIAS: Record<string, Musculo[]> = {
  // Tren superior
  "pecho": ["pecho"],
  "espalda": ["espalda"],
  "espalda alta": ["espalda"],
  "hombro": ["hombro"],
  "hombro posterior": ["hombro"],
  "biceps": ["biceps"],
  "bíceps": ["biceps"],
  "triceps": ["triceps"],
  "tríceps": ["triceps"],
  // Pierna
  "cuadriceps": ["cuadriceps"],
  "cuádriceps": ["cuadriceps"],
  "isquios": ["isquios"],
  "isquiosurales": ["isquios"],
  "gluteo": ["gluteo"],
  "glúteo": ["gluteo"],
  "gemelos": ["gemelo"],
  "gemelo": ["gemelo"],
  "abductores": ["aductores"],
  "aductores": ["aductores"],
  "piernas": ["cuadriceps", "gluteo"],
  // Centro
  "core": ["abdomen"],
  "core anterior": ["abdomen"],
  "abdomen": ["abdomen"],
  "abdomen bajo": ["abdomen"],
  "abdomen superior": ["abdomen"],
  "oblicuos": ["abdomen"],
  "lumbares": ["lumbar"],
  "espalda baja": ["lumbar"],
};

/** Normaliza la lista original de un ejercicio al vocabulario canónico. */
export function normalizarMusculos(originales: readonly string[] | undefined): Musculo[] {
  if (!originales) return [];
  const fuera = new Set<Musculo>();
  for (const bruto of originales) {
    const clave = bruto.trim().toLowerCase();
    for (const m of EQUIVALENCIAS[clave] ?? []) fuera.add(m);
  }
  return [...fuera];
}
