export declare function leerTokenGithub(): string | null;
export declare function guardarTokenGithub(token: string | null): void;
/** Comprueba que la llave funciona y puede escribir en el repositorio. */
export declare function probarTokenGithub(token: string): Promise<{
    ok: boolean;
    motivo?: string;
}>;
/**
 * Sube (o reemplaza) media/<nombre> en el repositorio. Devuelve la ruta
 * relativa que usa la app ("media/<nombre>").
 */
export declare function subirVideoGithub(nombreArchivo: string, archivo: Blob): Promise<string>;
/** Nombre de archivo limpio para un ejercicio: su id + extensión original. */
export declare function nombreArchivoPara(idEjercicio: string, archivo: File): string;
/**
 * Parecido entre el nombre de un archivo y el de un ejercicio (0 a 1).
 * Compara palabras, aceptando abreviaturas ("lat" ≈ "lateral").
 */
export declare function parecido(nombreArchivo: string, nombreEjercicio: string): number;
