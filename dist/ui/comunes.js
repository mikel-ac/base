/** Utilidades compartidas por todas las pantallas. */
/** Escapa texto para meterlo en HTML (buen hábito aunque los datos sean locales). */
export function esc(texto) {
    const div = document.createElement("div");
    div.textContent = texto;
    return div.innerHTML;
}
let avisoTimer;
/** Globo temporal de aviso en la parte inferior. */
export function aviso(texto) {
    document.querySelector(".aviso")?.remove();
    const el = document.createElement("div");
    el.className = "aviso";
    el.setAttribute("role", "status");
    el.textContent = texto;
    document.body.appendChild(el);
    window.clearTimeout(avisoTimer);
    avisoTimer = window.setTimeout(() => el.remove(), 2600);
}
/**
 * Entrada escalonada de pantalla (guía §6): añade la animación "rise" a los
 * hijos directos con retardo creciente. Llamar UNA vez por montaje, no en
 * cada repintado (para que la pantalla no "salte" con cada dato nuevo).
 */
export function animarEntrada(raiz) {
    let i = 0;
    for (const hijo of Array.from(raiz.children)) {
        if (!(hijo instanceof HTMLElement) || hijo.classList.contains("tabs"))
            continue;
        hijo.classList.add("rise");
        hijo.style.setProperty("--i", String(i++));
    }
}
export const VALORACION_TEXTO = {
    facil: "fácil",
    en_su_punto: "en su punto",
    dura: "dura",
};
/**
 * Protege un modal de cerrarse por accidente al hacer scroll.
 *
 * En móvil, al arrastrar para desplazar el contenido, el dedo puede empezar o
 * terminar sobre el velo (el fondo alrededor del panel) y el navegador emite
 * un `click` en él: el modal se cerraba solo. Esta utilidad recuerda dónde
 * empezó el gesto y expone `fueArrastre` para que quien maneja el click ignore
 * los desplazamientos.
 *
 * Uso:
 *   const gesto = protegerDeArrastre(velo);
 *   velo.addEventListener("click", (ev) => {
 *     if (objetivo === velo) { if (gesto.fueArrastre(ev)) return; cerrar(); }
 *   });
 */
export function protegerDeArrastre(velo, umbralPx = 10) {
    let inicio = null;
    velo.addEventListener("pointerdown", (ev) => {
        inicio = { x: ev.clientX, y: ev.clientY };
    });
    return {
        fueArrastre(ev) {
            if (!inicio)
                return false;
            return Math.abs(ev.clientX - inicio.x) > umbralPx || Math.abs(ev.clientY - inicio.y) > umbralPx;
        },
    };
}
/** Diseño de escritorio (menú lateral, dos columnas): mismo corte que el CSS. */
export const mqEscritorio = window.matchMedia("(min-width: 1024px)");
export function esEscritorio() {
    return mqEscritorio.matches;
}
