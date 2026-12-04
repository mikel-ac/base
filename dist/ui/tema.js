/**
 * TEMA CLARO/OSCURO. Tres opciones: "sistema" (por defecto, sigue
 * prefers-color-scheme), "claro" y "oscuro". La elección manual se guarda
 * en localStorage (local-first) y manda sobre el sistema. El index.html
 * aplica lo guardado antes de pintar para evitar el parpadeo inicial.
 */
const CLAVE = "base-tema";
export function temaActual() {
    try {
        const t = localStorage.getItem(CLAVE);
        if (t === "claro" || t === "oscuro")
            return t;
    }
    catch { /* almacenamiento no disponible: se queda en sistema */ }
    return "sistema";
}
export function fijarTema(tema) {
    try {
        if (tema === "sistema")
            localStorage.removeItem(CLAVE);
        else
            localStorage.setItem(CLAVE, tema);
    }
    catch { /* sin almacenamiento: al menos se aplica en esta visita */ }
    aplicarTema(tema);
}
export function aplicarTema(tema) {
    const raiz = document.documentElement;
    // "Sistema" no fija atributo: el CSS sigue el modo claro/oscuro del móvil.
    if (tema === "sistema")
        raiz.removeAttribute("data-theme");
    else
        raiz.setAttribute("data-theme", tema === "claro" ? "light" : "dark");
}
