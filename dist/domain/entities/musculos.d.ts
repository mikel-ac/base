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
export type Musculo = "pecho" | "espalda" | "hombro" | "biceps" | "triceps" | "cuadriceps" | "isquios" | "gluteo" | "gemelo" | "abdomen" | "lumbar" | "aductores";
export declare const MUSCULOS: readonly Musculo[];
export declare const MUSCULO_ETIQUETA: Record<Musculo, string>;
/** Grupos grandes, para repartir los días de forma equilibrada. */
export declare const MUSCULOS_EMPUJE: readonly Musculo[];
export declare const MUSCULOS_TIRON: readonly Musculo[];
export declare const MUSCULOS_PIERNA: readonly Musculo[];
export declare const MUSCULOS_CORE: readonly Musculo[];
/** Normaliza la lista original de un ejercicio al vocabulario canónico. */
export declare function normalizarMusculos(originales: readonly string[] | undefined): Musculo[];
