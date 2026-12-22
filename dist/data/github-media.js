/**
 * SUBIDA DE VÍDEOS A LA WEB (solo para quien mantiene el catálogo).
 *
 * Los vídeos de los ejercicios viven en la carpeta media/ del repositorio
 * de GitHub (mikel-ac/base) y GitHub Pages los sirve a todos. Con una
 * "llave" de GitHub (token de acceso con permiso de escritura SOLO en ese
 * repositorio), la app puede subirlos directamente, sin GitHub Desktop.
 *
 * La llave se guarda únicamente en este dispositivo (localStorage). No se
 * sincroniza con la cuenta ni viaja a ningún otro sitio que no sea la API
 * de GitHub.
 */
const CLAVE_TOKEN = "base.github_token";
const REPO = "mikel-ac/base";
const RAMA = "main";
const API = `https://api.github.com/repos/${REPO}/contents`;
export function leerTokenGithub() {
    try {
        const t = localStorage.getItem(CLAVE_TOKEN);
        return t && t.trim() ? t.trim() : null;
    }
    catch {
        return null;
    }
}
export function guardarTokenGithub(token) {
    try {
        if (token && token.trim())
            localStorage.setItem(CLAVE_TOKEN, token.trim());
        else
            localStorage.removeItem(CLAVE_TOKEN);
    }
    catch {
        /* sin almacenamiento */
    }
}
function cabeceras(token) {
    return {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    };
}
/** Comprueba que la llave funciona y puede escribir en el repositorio. */
export async function probarTokenGithub(token) {
    try {
        const r = await fetch(`https://api.github.com/repos/${REPO}`, { headers: cabeceras(token) });
        if (r.status === 401)
            return { ok: false, motivo: "La llave no es válida o ha caducado." };
        if (r.status === 404)
            return { ok: false, motivo: "La llave no tiene acceso al repositorio base." };
        if (!r.ok)
            return { ok: false, motivo: `GitHub respondió ${r.status}.` };
        const d = (await r.json());
        if (d.permissions && d.permissions.push === false) {
            return { ok: false, motivo: "La llave puede leer pero no subir archivos (falta el permiso Contents: escritura)." };
        }
        return { ok: true };
    }
    catch {
        return { ok: false, motivo: "Sin conexión con GitHub." };
    }
}
function aBase64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = "";
    const TROZO = 0x8000;
    for (let i = 0; i < bytes.length; i += TROZO) {
        bin += String.fromCharCode(...bytes.subarray(i, i + TROZO));
    }
    return btoa(bin);
}
/**
 * Sube (o reemplaza) media/<nombre> en el repositorio. Devuelve la ruta
 * relativa que usa la app ("media/<nombre>").
 */
export async function subirVideoGithub(nombreArchivo, archivo) {
    const token = leerTokenGithub();
    if (!token)
        throw new Error("Falta la llave de GitHub (Ajustes).");
    if (archivo.size > 40 * 1024 * 1024)
        throw new Error("El vídeo pesa más de 40 MB: expórtalo más ligero.");
    const ruta = `media/${nombreArchivo}`;
    const url = `${API}/${ruta.split("/").map(encodeURIComponent).join("/")}`;
    // Si ya existe, GitHub pide su "sha" para reemplazarlo.
    let sha;
    const previo = await fetch(`${url}?ref=${RAMA}`, { headers: cabeceras(token) });
    if (previo.ok)
        sha = (await previo.json()).sha;
    const contenido = aBase64(await archivo.arrayBuffer());
    const r = await fetch(url, {
        method: "PUT",
        headers: { ...cabeceras(token), "Content-Type": "application/json" },
        body: JSON.stringify({
            message: `Vídeo: ${nombreArchivo}`,
            content: contenido,
            branch: RAMA,
            ...(sha ? { sha } : {}),
        }),
    });
    if (!r.ok) {
        const txt = r.status === 401 ? "la llave no es válida o ha caducado" : r.status === 403 ? "la llave no tiene permiso para subir" : `error ${r.status}`;
        throw new Error(`No se pudo subir ${nombreArchivo}: ${txt}.`);
    }
    return ruta;
}
/** Nombre de archivo limpio para un ejercicio: su id + extensión original. */
export function nombreArchivoPara(idEjercicio, archivo) {
    const ext = (archivo.name.match(/\.(mp4|webm|m4v|mov)$/i)?.[1] ?? "mp4").toLowerCase();
    const base = idEjercicio
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    return `${base || "ejercicio"}.${ext}`;
}
/** Quita extensión, números sueltos y símbolos: "remo goma (1).mp4" → "remo goma". */
function limpiar(t) {
    return t
        .replace(/\.[a-z0-9]{2,4}$/i, "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[_\-.()]+/g, " ")
        .replace(/\b(con|de|del|la|el|en|a|y|v\d+|final|loop|\d+)\b/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}
/**
 * Parecido entre el nombre de un archivo y el de un ejercicio (0 a 1).
 * Compara palabras, aceptando abreviaturas ("lat" ≈ "lateral").
 */
export function parecido(nombreArchivo, nombreEjercicio) {
    const a = limpiar(nombreArchivo).split(" ").filter(Boolean);
    const b = limpiar(nombreEjercicio).split(" ").filter(Boolean);
    if (a.length === 0 || b.length === 0)
        return 0;
    const casa = (x, y) => x === y || (x.length >= 3 && y.startsWith(x)) || (y.length >= 3 && x.startsWith(y));
    const enB = a.filter((x) => b.some((y) => casa(x, y))).length;
    const enA = b.filter((y) => a.some((x) => casa(x, y))).length;
    return (enB + enA) / (a.length + b.length);
}
