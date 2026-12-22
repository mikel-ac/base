/**
 * ARRASTRAR PARA REORDENAR (táctil y ratón, con Pointer Events).
 * Se arrastra desde el asa (`[data-asa]`); si llegas al borde de la pantalla,
 * la lista se desplaza sola. Al soltar avisa con la posición de origen y la
 * de destino dentro de su lista.
 */
export function activarReordenar(
  raiz: HTMLElement,
  sel: { fila: string; lista: string },
  alSoltar: (lista: HTMLElement, desde: number, hasta: number) => void
): () => void {
  let a: { fila: HTMLElement; lista: HTMLElement; fantasma: HTMLElement; offsetY: number; desde: number; y: number; id: number } | null = null;
  let cuadro = 0;

  const filasDe = (l: HTMLElement): HTMLElement[] => Array.from(l.querySelectorAll<HTMLElement>(sel.fila));

  /** El contenedor que hace scroll (panel) o null si es la página. */
  function conScroll(e: HTMLElement): HTMLElement | null {
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1) return p;
    }
    return null;
  }

  function recolocar(): void {
    if (!a) return;
    a.fantasma.style.top = `${a.y - a.offsetY}px`;
    const otras = filasDe(a.lista).filter((f) => f !== a!.fila);
    const antes = otras.find((f) => {
      const r = f.getBoundingClientRect();
      return a!.y < r.top + r.height / 2;
    });
    const siguiente = antes ?? null;
    if (siguiente) {
      if (a.fila.nextElementSibling !== siguiente) a.lista.insertBefore(a.fila, siguiente);
    } else if (otras.length > 0 && otras[otras.length - 1]!.nextElementSibling !== a.fila) {
      otras[otras.length - 1]!.after(a.fila);
    }
  }

  function autoScroll(): void {
    if (!a) return;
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

  function bajar(ev: PointerEvent): void {
    const asa = (ev.target as HTMLElement).closest<HTMLElement>("[data-asa]");
    const fila = asa?.closest<HTMLElement>(sel.fila);
    const lista = fila?.closest<HTMLElement>(sel.lista);
    if (!asa || !fila || !lista || a || ev.button > 0) return;
    ev.preventDefault();
    const r = fila.getBoundingClientRect();
    const fantasma = fila.cloneNode(true) as HTMLElement;
    fantasma.classList.add("fantasma-fila");
    fantasma.style.width = `${r.width}px`;
    fantasma.style.left = `${r.left}px`;
    fantasma.style.top = `${r.top}px`;
    document.body.appendChild(fantasma);
    fila.classList.add("arrastrando");
    a = { fila, lista, fantasma, offsetY: ev.clientY - r.top, desde: filasDe(lista).indexOf(fila), y: ev.clientY, id: ev.pointerId };
    cuadro = requestAnimationFrame(autoScroll);
  }
  function mover(ev: PointerEvent): void {
    if (!a || ev.pointerId !== a.id) return;
    a.y = ev.clientY;
    recolocar();
  }
  function soltar(ev: PointerEvent): void {
    if (!a || ev.pointerId !== a.id) return;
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
