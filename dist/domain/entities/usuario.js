export const HABITUAL_POR_DEFECTO = {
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
export function habitualDe(u) {
    return { ...HABITUAL_POR_DEFECTO, ...(u.habitual ?? {}) };
}
