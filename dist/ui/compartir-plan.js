import { uuid } from "../core/util.js";
import { aviso } from "./comunes.js";
import { confirmarResumen } from "./dialogo.js";
const PARAM = "plan";
function aBase64Url(texto) {
    const bytes = new TextEncoder().encode(texto);
    let bin = "";
    for (const b of bytes)
        bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function deBase64Url(b64) {
    const normal = b64.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(normal + "===".slice((normal.length + 3) % 4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
}
/** Enlace para compartir este entrenamiento. */
export function enlacePlan(plan, autor) {
    const f = plan.fijo;
    const paquete = {
        v: 1,
        n: plan.nombre,
        ...(autor && autor !== "Yo" ? { de: autor } : {}),
        w: f.workSec,
        r: f.restSec,
        c: f.calentamiento.map((l) => l.ejercicioId),
        p: f.principal.map((l) => l.ejercicioId),
        ...(f.circuito
            ? { s: [f.circuito.vueltas, f.circuito.descansoVueltaSec, f.circuito.modo, f.circuito.repeticiones] }
            : {}),
    };
    const base = location.origin + location.pathname.replace(/index\.html$/, "");
    return `${base}?${PARAM}=${aBase64Url(JSON.stringify(paquete))}`;
}
/** Abre el menú de compartir del móvil (WhatsApp, etc.) o, si no hay, WhatsApp web. */
export async function compartirPlan(plan, autor) {
    const url = enlacePlan(plan, autor);
    const texto = `Te paso un entrenamiento de Base: "${plan.nombre}". Ábrelo y guárdalo en tus Planes:`;
    const nav = navigator;
    if (nav.share) {
        try {
            await nav.share({ title: plan.nombre, text: texto, url });
            return;
        }
        catch (e) {
            if (e?.name === "AbortError")
                return; // cancelado por el usuario
        }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${texto} ${url}`)}`, "_blank");
}
function leerPaquete() {
    try {
        const crudo = new URLSearchParams(location.search).get(PARAM);
        if (!crudo)
            return null;
        const d = JSON.parse(deBase64Url(crudo));
        if (d?.v !== 1 || !Array.isArray(d.p) || typeof d.n !== "string")
            return null;
        return d;
    }
    catch {
        return null;
    }
}
function quitarParametro() {
    try {
        const url = new URL(location.href);
        url.searchParams.delete(PARAM);
        history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    catch { /* nada */ }
}
/**
 * Si la app se abrió desde un enlace de entrenamiento, pregunta si guardarlo
 * en Planes. Devuelve true si se guardó (para llevar a Planes).
 */
export async function importarDesdeEnlace(app, catalogo) {
    const d = leerPaquete();
    if (!d)
        return false;
    quitarParametro();
    const porId = new Map(catalogo.map((e) => [e.id, e]));
    const disponibles = d.p.filter((id) => porId.has(id)).length + d.c.filter((id) => porId.has(id)).length;
    const total = d.p.length + d.c.length;
    const series = d.s ? `${d.s[0]} series · ${d.p.length} ejercicios por serie` : `${d.p.length} ejercicios`;
    const ok = await confirmarResumen({
        titulo: "Te han pasado un entrenamiento",
        texto: d.de ? `"${d.n}", de ${d.de}. ¿Lo guardas en tus Planes?` : `"${d.n}". ¿Lo guardas en tus Planes?`,
        filas: [
            { etiqueta: "Estructura", valor: series },
            { etiqueta: "Tiempos", valor: d.s?.[2] === "repeticiones" ? `${d.s[3] ?? 12} repeticiones` : `${d.w}/${d.r} s` },
            ...(disponibles < total
                ? [{ etiqueta: "Ejercicios que no tienes", valor: `${total - disponibles} (se saltarán)`, ojo: true }]
                : []),
        ],
        aceptar: "Guardar en Planes",
        cancelar: "No, gracias",
    });
    if (!ok)
        return false;
    const fijo = {
        workSec: d.w,
        restSec: d.r,
        calentamiento: d.c.map((id) => ({ lineaId: uuid(), ejercicioId: id })),
        principal: d.p.map((id) => ({ lineaId: uuid(), ejercicioId: id })),
        ...(d.s
            ? { circuito: { vueltas: d.s[0], descansoVueltaSec: d.s[1], modo: d.s[2], ...(d.s[2] === "repeticiones" ? { repeticiones: d.s[3] ?? 12 } : {}) } }
            : {}),
    };
    try {
        const u = await app.repos.usuarios.obtenerActivo();
        await app.stores.planes.guardarFijo(u.id, d.n, fijo);
        void app.sync.sincronizar();
        aviso("Guardado en Planes.");
        return true;
    }
    catch {
        aviso("No se pudo guardar el entrenamiento.");
        return false;
    }
}
