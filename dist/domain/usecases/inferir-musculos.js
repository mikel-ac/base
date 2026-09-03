/** Reglas de más específica a más genérica. */
const REGLAS = [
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
function normalizar(texto) {
    return texto
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
}
/** Deduce los músculos de un ejercicio por su nombre. */
export function inferirMusculos(nombre) {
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
