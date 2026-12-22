/**
 * ARRASTRAR PARA REORDENAR (táctil y ratón, con Pointer Events).
 * Se arrastra desde el asa (`[data-asa]`); si llegas al borde de la pantalla,
 * la lista se desplaza sola. Al soltar avisa con la posición de origen y la
 * de destino dentro de su lista.
 */
export declare function activarReordenar(raiz: HTMLElement, sel: {
    fila: string;
    lista: string;
}, alSoltar: (lista: HTMLElement, desde: number, hasta: number) => void): () => void;
