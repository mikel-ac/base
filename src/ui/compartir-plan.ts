import type { EntrenamientoFijo } from "../domain/entities/entrenamiento-fijo.js";
import type { PlanGuardado } from "../domain/entities/plan-guardado.js";
import type { Ejercicio } from "../domain/entities/ejercicio.js";
import { cargarCatalogo } from "../data/seed/cargar-catalogo.js";
import { codificarPlan, descodificarPlan } from "../domain/usecases/codigo-plan.js";
import { uuid } from "../core/util.js";
import { aviso } from "./comunes.js";
import { confirmarResumen } from "./dialogo.js";
import type { App } from "../app.js";

/**
 * COMPARTIR ENTRENAMIENTOS POR ENLACE (sin servidor).
 *
 * El entrenamiento viaja DENTRO del enlace, en un código corto (ver
 * codigo-plan.ts): …/base/plan/?Rodilla-fuerte.40-20-3-60.XXXX.XXXX
 * La página plan/ solo pone la tarjeta que enseña WhatsApp y pasa a la app
 * con ?p=<código>. Al abrirlo, se pregunta si guardarlo en Planes.
 *
 * Los enlaces largos de antes (?plan=<datos>) se siguen leyendo.
 */

interface PaqueteV1 {
  v: 1;
  /** Nombre del entrenamiento. */
  n: string;
  /** Quién lo envía (opcional). */
  de?: string;
  w: number;
  r: number;
  /** Ids de calentamiento y principal (una entrada por ejercicio, sin lados). */
  c: string[];
  p: string[];
  /** Series: [vueltas, descanso entre series, modo, repeticiones]. */
  s?: [number, number, "tiempo" | "repeticiones", number?];
}

const PARAM = "plan";
const PARAM_CORTO = "p";

function aBase64Url(texto: string): string {
  const bytes = new TextEncoder().encode(texto);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function deBase64Url(b64: string): string {
  const normal = b64.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(normal + "===".slice((normal.length + 3) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Enlace para compartir este entrenamiento. */
export function enlacePlan(plan: PlanGuardado & { fijo: EntrenamientoFijo }, autor?: string): string {
  const f = plan.fijo;
  const base = location.origin + location.pathname.replace(/index\.html$/, "");
  const corto = codificarPlan(plan.nombre, f, cargarCatalogo().map((e) => e.id));
  if (corto) return `${base}plan/?${corto}`;
  // Reserva: el formato largo de siempre.
  const paquete: PaqueteV1 = {
    v: 1,
    n: plan.nombre,
    ...(autor && autor !== "Yo" ? { de: autor } : {}),
    w: f.workSec,
    r: f.restSec,
    c: f.calentamiento.map((l) => l.ejercicioId),
    p: f.principal.map((l) => l.ejercicioId),
    ...(f.circuito
      ? { s: [f.circuito.vueltas, f.circuito.descansoVueltaSec, f.circuito.modo, f.circuito.repeticiones] as PaqueteV1["s"] }
      : {}),
  };
  return `${base}?${PARAM}=${aBase64Url(JSON.stringify(paquete))}`;
}

/** Abre el menú de compartir del móvil (WhatsApp, etc.) o, si no hay, WhatsApp web. */
export async function compartirPlan(plan: PlanGuardado & { fijo: EntrenamientoFijo }, autor?: string): Promise<void> {
  const url = enlacePlan(plan, autor);
  const c = plan.fijo.circuito;
  const n = plan.fijo.principal.length;
  const ejercicios = `${n} ${n === 1 ? "ejercicio" : "ejercicios"}`;
  const resumen = c ? `${c.vueltas} ${c.vueltas === 1 ? "serie" : "series"} · ${ejercicios}` : ejercicios;
  // El enlace va dentro del texto, en su propia línea (si se pasa aparte,
  // Android lo pega a continuación de la frase).
  const texto = `Te paso un entrenamiento: *${plan.nombre}*\n${resumen}\n\n${url}`;
  const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> };
  if (nav.share) {
    try {
      await nav.share({ title: plan.nombre, text: texto });
      return;
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return; // cancelado por el usuario
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank");
}

function leerPaquete(idsCatalogo: string[]): PaqueteV1 | null {
  try {
    const corto = new URLSearchParams(location.search).get(PARAM_CORTO);
    if (corto) {
      const x = descodificarPlan(corto, idsCatalogo);
      if (!x) return null;
      const k = x.circuito;
      return {
        v: 1, n: x.nombre, w: x.workSec, r: x.restSec, c: x.calentamiento, p: x.principal,
        ...(k ? { s: [k.vueltas, k.descansoVueltaSec, k.modo, k.repeticiones] as PaqueteV1["s"] } : {}),
      };
    }
    const crudo = new URLSearchParams(location.search).get(PARAM);
    if (!crudo) return null;
    const d = JSON.parse(deBase64Url(crudo)) as PaqueteV1;
    if (d?.v !== 1 || !Array.isArray(d.p) || typeof d.n !== "string") return null;
    return d;
  } catch {
    return null;
  }
}

function quitarParametro(): void {
  try {
    const url = new URL(location.href);
    url.searchParams.delete(PARAM);
    url.searchParams.delete(PARAM_CORTO);
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  } catch { /* nada */ }
}

/**
 * Si la app se abrió desde un enlace de entrenamiento, pregunta si guardarlo
 * en Planes. Devuelve true si se guardó (para llevar a Planes).
 */
export async function importarDesdeEnlace(app: App, catalogo: Ejercicio[]): Promise<boolean> {
  const q = new URLSearchParams(location.search);
  if (!q.has(PARAM) && !q.has(PARAM_CORTO)) return false;
  const d = leerPaquete(catalogo.map((e) => e.id));
  quitarParametro();
  if (!d) {
    aviso("Ese enlace está incompleto. Pide que te lo envíen otra vez.");
    return false;
  }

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
        ? [{ etiqueta: "Aún no los tienes", valor: `${total - disponibles} ${total - disponibles === 1 ? "ejercicio" : "ejercicios"}. Saldrán al entrar con tu cuenta en Ajustes`, ojo: true }]
        : []),
    ],
    aceptar: "Guardar en Planes",
    cancelar: "No, gracias",
  });
  if (!ok) return false;

  const fijo: EntrenamientoFijo = {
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
  } catch {
    aviso("No se pudo guardar el entrenamiento.");
    return false;
  }
}
