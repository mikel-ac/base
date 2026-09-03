import type { Musculo } from "../entities/musculos.js";

/**
 * INFERIDOR DE MÚSCULOS a partir del nombre del ejercicio.
 *
 * Se usa para rellenar de golpe los músculos de los ejercicios propios (que
 * nacen sin ellos) y de los que se añadan en el futuro. Funciona por PALABRAS
 * CLAVE, no por una lista cerrada de nombres, así que un ejercicio nuevo que
 * se llame "flexión diamante" ya se reconoce sin tocar nada.
 *
 * El orden importa: las reglas más específicas van primero, porque la primera
 * que encaja es la que manda. Por ejemplo "flexión militar" debe caer en la
 * regla de "militar" (tríceps) antes que en la genérica de "flexión".
 *
 * Los ejercicios de movilidad, estiramiento y calentamiento se dejan a
 * PROPÓSITO sin músculos: no son trabajo de fuerza y ensuciarían el reparto
 * de los circuitos.
 */

interface Regla {
  /** Fragmentos que deben aparecer en el nombre normalizado. */
  claves: readonly string[];
  musculos: readonly Musculo[];
}

/** Reglas de más específica a más genérica. */
const REGLAS: readonly Regla[] = [
  // --- Movilidad / calentamiento: sin músculos (se detectan y se saltan) ---
  { claves: ["estiramiento", "estirar", "movilidad", "calentar", "calentamiento", "gato vaca", "gato-vaca", "cobra", "esfinge", "thread", "limpiaparabrisas", "flex-tobillo", "flex tobillo"], musculos: [] },

  // --- Combinados: llevan varios grupos, van antes que las reglas simples ---
  { claves: ["plancha-y-flexion", "flexion-y-escalador", "flexion-y-plancha"], musculos: ["pecho", "triceps", "abdomen"] },
  { claves: ["plancha-dorsal", "plancha dorsal"], musculos: ["espalda", "abdomen"] },
  // Prefijo "abd-": nomenclatura propia para abdominales. Va antes que reglas
  // como "remo" para que "abd-remo" no se clasifique como tirón de espalda.
  { claves: ["abd-", "abd "], musculos: ["abdomen"] },

  // --- Empuje específico ---
  { claves: ["militar"], musculos: ["triceps", "pecho", "hombro"] },
  { claves: ["triceps", "tríceps", "fondos"], musculos: ["triceps"] },
  { claves: ["pike"], musculos: ["hombro", "triceps"] },
  { claves: ["homoplato", "omoplato", "escapul"], musculos: ["espalda", "pecho"] },
  { claves: ["press-pecho", "press pecho", "apertura-pecho", "apertura pecho"], musculos: ["pecho", "triceps", "hombro"] },
  { claves: ["press-hombro", "press hombro", "press-militar"], musculos: ["hombro", "triceps"] },

  // --- Tirón ---
  { claves: ["face-pull", "face pull", "w-a-y", "pull-apart", "pull apart", "apertura-hombros", "apertura hombros"], musculos: ["espalda", "hombro"] },
  { claves: ["remo"], musculos: ["espalda", "biceps"] },
  { claves: ["curl", "biceps", "bíceps"], musculos: ["biceps"] },
  { claves: ["dorsal", "espalda"], musculos: ["espalda"] },
  { claves: ["superman"], musculos: ["lumbar", "gluteo"] },

  // --- Pierna específica ---
  { claves: ["sumo", "cossack", "side-squat", "side squat", "aductor", "abductor", "paso-lateral", "paso lateral", "monster"], musculos: ["cuadriceps", "gluteo", "aductores"] },
  { claves: ["peso-muerto", "peso muerto"], musculos: ["isquios", "gluteo", "lumbar"] },
  { claves: ["isquio", "femoral"], musculos: ["isquios"] },
  { claves: ["gemelo", "gemelos"], musculos: ["gemelo"] },
  { claves: ["puente", "gluteo", "glúteo"], musculos: ["gluteo", "isquios"] },
  { claves: ["zancada", "lunge", "split"], musculos: ["cuadriceps", "gluteo"] },
  { claves: ["sentadilla", "squat"], musculos: ["cuadriceps", "gluteo"] },

  // --- Core (después de pierna: "sentadilla-rodilla-arriba" es pierna) ---
  { claves: ["bird-dog", "bird dog"], musculos: ["abdomen", "espalda"] },
  { claves: ["lumbar", "lumbares"], musculos: ["lumbar"] },
  { claves: ["plancha", "abd-", "abdominal", "crunch", "hollow", "giro-ruso", "giro ruso", "dead-bug", "dead bug", "escalador", "mountain", "tocar-talones", "tocar talones", "tocar-tobillos", "levantar-piernas", "elevacion-piernas", "elevación", "rodilla-codo", "oblicuo", "core"], musculos: ["abdomen"] },

  // --- Compuestos y cardio ---
  { claves: ["burpee"], musculos: ["cuadriceps", "pecho", "abdomen"] },
  { claves: ["jumping", "correr", "rodillas-arriba", "rodilla-arriba", "high-knees", "salto", "saltos", "step", "boxeo", "comba"], musculos: ["cuadriceps", "gluteo"] },

  // --- Empuje genérico al final: "flexión" suelta ---
  { claves: ["flexion", "flexión", "flexiones", "pecho"], musculos: ["pecho", "triceps", "hombro"] },
  { claves: ["hombro"], musculos: ["hombro"] },
];

/** Quita acentos y normaliza para comparar sin sorpresas. */
function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export interface Inferencia {
  musculos: Musculo[];
  /** true si el nombre se reconoció como movilidad/estiramiento (sin músculos a propósito). */
  esMovilidad: boolean;
  /** true si ninguna regla encajó: hay que repasarlo a mano. */
  sinReconocer: boolean;
}

/** Deduce los músculos de un ejercicio por su nombre. */
export function inferirMusculos(nombre: string): Inferencia {
  const n = normalizar(nombre);
  for (const regla of REGLAS) {
    for (const clave of regla.claves) {
      if (n.includes(normalizar(clave))) {
        return {
          musculos: [...regla.musculos],
          esMovilidad: regla.musculos.length === 0,
          sinReconocer: false,
        };
      }
    }
  }
  return { musculos: [], esMovilidad: false, sinReconocer: true };
}
