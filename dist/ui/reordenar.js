/**
 * ARRASTRAR PARA REORDENAR (táctil y ratón, con Pointer Events).
 * Se arrastra desde el asa (`[data-asa]`); si llegas al borde de la pantalla,
 * la lista se desplaza sola. Al soltar avisa con la posición de origen y la
 * de destino dentro de su lista.
 */
export function activarReordenar(raiz, sel, alSoltar) {
    let a = null;
    let cuadro = 0;
    const filasDe = (l) => Array.from(l.querySelectorAll(sel.fila));
    /** El contenedor que hace scroll (panel) o null si es la página. */
    function conScroll(e) {
        for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
            if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1)
                return p;
        }
        return null;
    }
    function recolocar() {
        if (!a)
            return;
        a.fantasma.style.top = `${a.y - a.offsetY}px`;
        const otras = filasDe(a.lista).filter((f) => f !== a.fila);
        const antes = otras.find((f) => {
            const r = f.getBoundingClientRect();
            return a.y < r.top + r.height / 2;
        });
        const siguiente = antes ?? null;
        if (siguiente) {
            if (a.fila.nextElementSibling !== siguiente)
                a.lista.insertBefore(a.fila, siguiente);
        }
        else if (otras.length > 0 && otras[otras.length - 1].nextElementSibling !== a.fila) {
            otras[otras.length - 1].after(a.fila);
        }
    }
    function autoScroll() {
        if (!a)
            return;
        const caja = conScroll(a.lista);
        const r = caja?.getBoundingClientRect();
        const arriba = Math.max(0, r?.top ?? 0) + 70;
        const abajo = Math.min(window.innerHeight, r?.bottom ?? window.innerHeight) - 70;
        const d = a.y < arriba ? -Math.min(12, (arriba - a.y) / 5) : a.y > abajo ? Math.min(12, (a.y - abajo) / 5) : 0;
        if (d !== 0) {
            (caja ?? window).scrollBy(0, d);
            recolocar();
        }
        cuadro = requestAnimationFrame(autoScroll);
    }
    function bajar(ev) {
        const asa = ev.target.closest("[data-asa]");
        const fila = asa?.closest(sel.fila);
        const lista = fila?.closest(sel.lista);
        if (!asa || !fila || !lista || a || ev.button > 0)
            return;
        ev.preventDefault();
        const r = fila.getBoundingClientRect();
        const fantasma = fila.cloneNode(true);
        fantasma.classList.add("fantasma-fila");
        fantasma.style.width = `${r.width}px`;
        fantasma.style.left = `${r.left}px`;
        fantasma.style.top = `${r.top}px`;
        document.body.appendChild(fantasma);
        fila.classList.add("arrastrando");
        a = { fila, lista, fantasma, offsetY: ev.clientY - r.top, desde: filasDe(lista).indexOf(fila), y: ev.clientY, id: ev.pointerId };
        cuadro = requestAnimationFrame(autoScroll);
    }
    function mover(ev) {
        if (!a || ev.pointerId !== a.id)
            return;
        a.y = ev.clientY;
        recolocar();
    }
    function soltar(ev) {
        if (!a || ev.pointerId !== a.id)
            return;
        const { fila, lista, fantasma, desde } = a;
        a = null;
        cancelAnimationFrame(cuadro);
        fantasma.remove();
        fila.classList.remove("arrastrando");
        alSoltar(lista, desde, filasDe(lista).indexOf(fila));
    }
    raiz.addEventListener("pointerdown", bajar);
    // En window: al mover la fila en el documento se pierde la captura del puntero.
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);
    return () => {
        cancelAnimationFrame(cuadro);
        a?.fantasma.remove();
        a = null;
        raiz.removeEventListener("pointerdown", bajar);
        window.removeEventListener("pointermove", mover);
        window.removeEventListener("pointerup", soltar);
        window.removeEventListener("pointercancel", soltar);
    };
}
