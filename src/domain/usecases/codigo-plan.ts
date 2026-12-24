import type { EntrenamientoFijo } from "../entities/entrenamiento-fijo.js";

/**
 * CÓDIGO CORTO DE UN ENTRENAMIENTO (para enlaces). Funciones puras.
 *
 *   Nombre-legible . trabajo-descanso[-series-descansoSerie[-reps]] [. arreglos] . calentamiento . principal
 *   Rodilla-fuerte.40-20-3-60.2h74lC….tNrQ6A…
 *
 * Cada ejercicio son 3 letras sacadas de su id, siempre las mismas en
 * cualquier dispositivo. NO CAMBIAR `codigoEjercicio`: rompería los enlaces
 * ya enviados.
 */

const A62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const LARGO = 3;
const TILDES = "áéíóúüñÁÉÍÓÚÜÑ";
const LLANAS = "aeiouunAEIOUUN";
/** Ejercicio recibido que aún no está en este catálogo: se guarda su código. */
const PENDIENTE = "cod:";

export function codigoEjercicio(id: string): string {
  if (id.startsWith(PENDIENTE)) return id.slice(PENDIENTE.length);
  let x = 2166136261;
  for (const b of new TextEncoder().encode(id)) x = Math.imul(x ^ b, 16777619) >>> 0;
  let s = "";
  for (let i = 0; i < LARGO; i++) { s += A62[x % 62]; x = Math.floor(x / 62); }
  return s;
}

/** Si la línea apunta a un código pendiente y el catálogo ya lo tiene, da el id real. */
export function resolverCodigo(ejercicioId: string, idsCatalogo: string[]): string {
  if (!ejercicioId.startsWith(PENDIENTE)) return ejercicioId;
  const c = ejercicioId.slice(PENDIENTE.length);
  return idsCatalogo.find((id) => codigoEjercicio(id) === c) ?? ejercicioId;
}

export function esPendiente(ejercicioId: string): boolean {
  return ejercicioId.startsWith(PENDIENTE);
}

function b64(t: string): string {
  let bin = "";
  for (const b of new TextEncoder().encode(t)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function deB64(t: string): string {
  const n = t.replace(/-/g, "+").replace(/_/g, "/");
  return new TextDecoder().decode(Uint8Array.from(atob(n + "===".slice((n.length + 3) % 4)), (c) => c.charCodeAt(0)));
}

/** "2 · Pierna y glúteo" → "2_Pierna-y-gluteo" + arreglos para recuperar la tilde. */
function nombreAUrl(nombre: string): { url: string; arreglos: string } {
  const compacto = nombre.replace(/ · /g, "_").replace(/, /g, "~").replace(/ /g, "-");
  let url = "";
  let arreglos = "a";
  for (const ch of compacto) {
    const k = TILDES.indexOf(ch);
    if (k >= 0) { arreglos += (A62[url.length] ?? "!") + A62[k]; url += LLANAS[k]; }
    else url += ch;
  }
  const limpio = /^[A-Za-z0-9_~-]+$/.test(url) && !/[-_~]/.test(nombre) && !arreglos.includes("!");
  if (limpio) return { url, arreglos: arreglos === "a" ? "" : arreglos };
  const legible = nombre.normalize("NFD").replace(/[^A-Za-z0-9 ]/g, "").trim().replace(/ +/g, "-").slice(0, 40);
  return { url: legible || "Plan", arreglos: "b" + b64(nombre) };
}

function nombreDeUrl(url: string, arreglos: string): string {
  if (arreglos.startsWith("b")) return deB64(arreglos.slice(1));
  const letras = [...url];
  for (let i = 1; i + 1 < arreglos.length; i += 2) {
    const pos = A62.indexOf(arreglos[i]!);
    const t = TILDES[A62.indexOf(arreglos[i + 1]!)];
    if (t && pos >= 0 && pos < letras.length) letras[pos] = t;
  }
  return letras.join("").replace(/_/g, " · ").replace(/~/g, ", ").replace(/-/g, " ");
}

/** null si dos ejercicios del catálogo comparten código y este plan usa uno (rarísimo). */
export function codificarPlan(nombre: string, f: EntrenamientoFijo, idsCatalogo: string[]): string | null {
  const dueno = new Map<string, string>();
  const repetidos = new Set<string>();
  for (const id of idsCatalogo) {
    const c = codigoEjercicio(id);
    if (dueno.has(c) && dueno.get(c) !== id) repetidos.add(c);
    dueno.set(c, id);
  }
  const cods = (l: { ejercicioId: string }[]) => l.map((x) => codigoEjercicio(x.ejercicioId));
  const cal = cods(f.calentamiento);
  const pri = cods(f.principal);
  if ([...cal, ...pri].some((c) => repetidos.has(c))) return null;
  const n = nombreAUrl(nombre);
  const nums = [f.workSec, f.restSec];
  if (f.circuito) {
    nums.push(f.circuito.vueltas, f.circuito.descansoVueltaSec);
    if (f.circuito.modo === "repeticiones") nums.push(f.circuito.repeticiones ?? 12);
  }
  return [n.url, nums.join("-"), ...(n.arreglos ? [n.arreglos] : []), cal.join("") || "0", pri.join("")].join(".");
}

export interface PlanDescodificado {
  nombre: string;
  workSec: number;
  restSec: number;
  calentamiento: string[];
  principal: string[];
  circuito?: NonNullable<EntrenamientoFijo["circuito"]>;
}

/** Lee un código. Viene de fuera: todo se comprueba, y lo raro da null. */
export function descodificarPlan(codigo: string, idsCatalogo: string[]): PlanDescodificado | null {
  try {
    const t = codigo.split(".");
    if (t.length !== 4 && t.length !== 5) return null;
    const nums = t[1]!.split("-").map(Number);
    if (![2, 4, 5].includes(nums.length) || nums.some((n) => !Number.isInteger(n) || n < 0 || n > 600)) return null;
    const lista = (s: string): string[] | null => {
      if (s === "0") return [];
      if (!/^[0-9A-Za-z]+$/.test(s) || s.length % LARGO !== 0 || s.length > LARGO * 60) return null;
      return (s.match(/.{3}/g) ?? []).map((c) => resolverCodigo(PENDIENTE + c, idsCatalogo));
    };
    const calentamiento = lista(t[t.length - 2]!);
    const principal = lista(t[t.length - 1]!);
    if (!calentamiento || !principal || principal.length === 0) return null;
    const [w, r, v, d, reps] = nums as [number, number, number?, number?, number?];
    if (w < 5 || (v !== undefined && (v < 1 || v > 10))) return null;
    return {
      nombre: nombreDeUrl(t[0]!, t.length === 5 ? t[2]! : "").slice(0, 80),
      workSec: w,
      restSec: r,
      calentamiento,
      principal,
      ...(v !== undefined && d !== undefined
        ? {
            circuito: {
              vueltas: v,
              descansoVueltaSec: d,
              modo: reps ? ("repeticiones" as const) : ("tiempo" as const),
              ...(reps ? { repeticiones: reps } : {}),
            },
          }
        : {}),
    };
  } catch {
    return null;
  }
}
