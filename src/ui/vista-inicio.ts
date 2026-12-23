import type { PlanSesion } from "../domain/entities/configuracion.js";
import type { Usuario, EntrenoHabitual } from "../domain/entities/usuario.js";
import { habitualDe } from "../domain/entities/usuario.js";
import type { Material } from "../domain/entities/tipos.js";
import { MATERIALES_UI, alternarMaterialUI, materialUIActivo } from "../domain/entities/tipos.js";
import { ENFOQUES_DIA, generarPlanSeries } from "../domain/usecases/generar-circuito.js";
import type { Resultado } from "../core/resultado.js";
import type { InicioState } from "../state/inicio-store.js";
import { animarEntrada, aviso, esc, esEscritorio } from "./comunes.js";
import type { Ctx, Nav } from "./main.js";
import { htmlNav, manejarNav } from "./nav.js";
import { leerSesionActiva, borrarSesionActiva } from "./vista-sesion.js";
import { mostrarDetallePlan } from "./panel-detalle.js";

/**
 * PANTALLA DE INICIO (dic 2026). Gira alrededor de TU ENTRENAMIENTO HABITUAL
 * por series (p. ej. Cuerpo entero · 3 series × 10 min), con un toque:
 *
 *  - Tarjeta grande: el habitual, el material de hoy y Empezar (abre la
 *    lista previa para ajustar ejercicios).
 *  - "Cambiar para hoy": series, minutos por serie y tiempo/repeticiones,
 *    solo para hoy. El habitual en sí se cambia en Ajustes.
 *  - "Otros entrenamientos": otra zona para hoy (pierna y glúteo, tren
 *    superior…) y, al final, la sesión corrida y el montaje completo.
 *
 * Lo elegido "para hoy" vive en memoria mientras la app está abierta: si
 * vuelves de la lista previa, sigue como lo dejaste.
 */

interface Hoy {
  enfoqueId: string;
  series: number;
  minutosPorSerie: number;
  modo: "tiempo" | "repeticiones";
  repeticiones: number;
  workSec: number;
  restSec: number;
}

let hoy: Hoy | null = null;
// En escritorio hay sitio: las dos secciones salen abiertas.
let hoyAbierto = esEscritorio();
let otrosAbierto = esEscritorio();
let tiemposAbierto = false;

const MINUTOS_SERIE = [8, 10, 12, 14, 15, 20];

function fechaDeHoy(): string {
  return new Date().toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "short" }).replace(",", " ·");
}

function diaCorto(ts: number): string {
  return new Date(ts).toLocaleDateString("es-ES", { weekday: "long" });
}

function hoyDesde(h: EntrenoHabitual): Hoy {
  return {
    enfoqueId: h.enfoqueId, series: h.series, minutosPorSerie: h.minutosPorSerie,
    modo: h.modo, repeticiones: h.repeticiones, workSec: h.workSec, restSec: h.restSec,
  };
}

function nombreEnfoque(id: string): string {
  return ENFOQUES_DIA.find((e) => e.id === id)?.nombre ?? "Cuerpo entero";
}

export function montarInicio(ctx: Ctx, nav: Nav): () => void {
  const { raiz, app } = ctx;
  let animado = false;

  function esDistintoDelHabitual(h: EntrenoHabitual, d: Hoy): boolean {
    return (
      h.enfoqueId !== d.enfoqueId || h.series !== d.series || h.minutosPorSerie !== d.minutosPorSerie ||
      h.modo !== d.modo || (d.modo === "repeticiones" && h.repeticiones !== d.repeticiones) ||
      (d.modo === "tiempo" && (h.workSec !== d.workSec || h.restSec !== d.restSec))
    );
  }

  function pintar(estado: InicioState): void {
    // Mientras carga no se pinta con datos viejos (el habitual podría haber
    // cambiado en Ajustes): se espera a los nuevos.
    if (estado.cargando) {
      if (!raiz.querySelector(".habitual")) raiz.innerHTML = `<p class="cargando">Cargando…</p>`;
      return;
    }
    if (estado.error) {
      raiz.innerHTML = `<p class="cargando">${esc(estado.error)}</p>`;
      return;
    }
    const u = estado.usuario!;
    const m = estado.metricas!;
    const h = habitualDe(u);
    hoy ??= hoyDesde(h);
    const d = hoy;
    const cambiado = esDistintoDelHabitual(h, d);

    const totalMin = h.calentamientoMin + d.series * d.minutosPorSerie + Math.round(((d.series - 1) * h.descansoSerieSec) / 60);
    const dentro = d.modo === "tiempo" ? `${d.workSec}/${d.restSec} s` : `${d.repeticiones} repeticiones`;

    const puntos = Array.from({ length: m.objetivoSemanal }, (_, i) => `<i class="${i < m.sesionesEstaSemana ? "f" : ""}"></i>`).join("");

    const ultima = estado.ultimaSesion;
    const lineaUltima = ultima
      ? `Última · ${esc(diaCorto(ultima.ts))} · ${ultima.durMin} min`
      : "Aún sin sesiones: la primera marca el comienzo.";

    const sesionGuardada = leerSesionActiva();
    const cardResume = sesionGuardada
      ? `
      <section class="card resume" aria-label="Sesión sin terminar">
        <p class="lbl">Sesión sin terminar</p>
        <div class="sug-t">Retoma donde lo dejaste</div>
        <div class="row" style="margin-top:14px">
          <button class="btn primary" data-accion="continuar-sesion">Continuar</button>
          <button class="btn" data-accion="descartar-sesion">Descartar</button>
        </div>
      </section>`
      : "";

    const chipsMaterial = MATERIALES_UI.filter(
      (mat) => ["esterilla", "gomas", "tabla"].includes(mat.id) || materialUIActivo(mat, u.materialPorDefecto)
    )
      .map((mat) => `<button class="chip ${materialUIActivo(mat, u.materialPorDefecto) ? "on" : ""}" data-material="${mat.id}">${mat.nombre}</button>`)
      .join("");

    const filaStepper = (accion: string, etiqueta: string, pista: string, valor: string) => `
      <div class="frow">
        <div><div class="nm">${etiqueta}</div><div class="hint">${pista}</div></div>
        <div class="stp">
          <button data-accion="${accion}-menos" aria-label="Menos ${etiqueta.toLowerCase()}">−</button>
          <span class="v">${valor}</span>
          <button data-accion="${accion}-mas" aria-label="Más ${etiqueta.toLowerCase()}">+</button>
        </div>
      </div>`;

    const porSerie = Math.max(1, Math.round((d.minutosPorSerie * 60) / (d.workSec + d.restSec)));
    const bloqueTiempos = `
      <div class="tiempos-fila">
        <span class="tiempos-txt">${d.workSec} s trabajo · ${d.restSec} s descanso</span>
        <button class="tiempos-btn" data-accion="tiempos" aria-expanded="${tiemposAbierto}">${tiemposAbierto ? "Ocultar ▴" : "Cambiar ▾"}</button>
      </div>
      ${tiemposAbierto
        ? `${filaStepper("trabajo", "Trabajo", "cada ejercicio", `${d.workSec} s`)}
           ${filaStepper("descanso", "Descanso", "entre ejercicios", `${d.restSec} s`)}
           <p class="hint">Así caben ${porSerie} ejercicios en cada serie de ${d.minutosPorSerie} min.</p>`
        : ""}`;

    const bloqueHoy = hoyAbierto
      ? `
      <section class="card inicio-hoy">
        ${filaStepper("series", "Series", "veces que repites la serie", String(d.series))}
        <div>
          <p class="lbl" style="margin-top:12px">Minutos por serie</p>
          <div class="chips">${MINUTOS_SERIE.map((n) => `<button class="chip ${d.minutosPorSerie === n ? "on" : ""}" data-minserie="${n}">${n} min</button>`).join("")}</div>
        </div>
        <div>
          <p class="lbl" style="margin-top:12px">Dentro de la serie</p>
          <div class="seg">
            <button data-modo="tiempo" class="${d.modo === "tiempo" ? "on" : ""}">Por tiempo</button>
            <button data-modo="repeticiones" class="${d.modo === "repeticiones" ? "on" : ""}">Por repeticiones</button>
          </div>
          ${d.modo === "repeticiones"
            ? filaStepper("reps", "Repeticiones", 'avanzas tú con "Hecho"', String(d.repeticiones))
            : bloqueTiempos}
        </div>
        ${cambiado ? `<button class="link" data-accion="volver-habitual" style="padding-left:0;margin-top:6px">Volver a mi entrenamiento habitual</button>` : ""}
        <p class="hint" style="margin-top:8px">Solo para hoy. Tu entrenamiento habitual se cambia en Ajustes.</p>
      </section>`
      : "";

    const bloqueOtros = otrosAbierto
      ? `
      <section class="inicio-otros">
        ${ENFOQUES_DIA.filter((e) => e.id !== d.enfoqueId)
          .map((e) => `<button class="otro-fila" data-enfoque="${e.id}"><span>${esc(e.nombre)}</span><span class="chev">›</span></button>`)
          .join("")}
        <button class="link" data-accion="montar" style="padding-left:0;margin-top:4px">Sesión corrida (sin series)</button>
      </section>`
      : "";

    raiz.innerHTML = `
      <header class="hd">
        <div>
          <div class="brand">Base</div>
          <p class="date">${esc(fechaDeHoy())}</p>
        </div>
        <div class="semana-mini" aria-label="${m.sesionesEstaSemana} de ${m.objetivoSemanal} esta semana">
          <div class="dots">${puntos}</div>
          <p class="date">${m.sesionesEstaSemana} de ${m.objetivoSemanal} esta semana</p>
        </div>
      </header>

      <div class="grupo inicio-cols">
      <div class="grupo inicio-a">
      ${cardResume}

      <section class="card sug habitual" aria-label="Tu entrenamiento">
        <p class="lbl">${cambiado ? "Para hoy" : "Tu entrenamiento"}</p>
        <div class="hab-t">${esc(nombreEnfoque(d.enfoqueId))}</div>
        <div class="hab-s">${d.series} ${d.series === 1 ? "serie" : "series"} × ${d.minutosPorSerie} min</div>
        <p class="hint" style="margin:2px 0 12px">${h.calentamientoMin} min de calentamiento · ${dentro} · ${totalMin} min en total</p>
        <p class="lbl" style="margin-bottom:8px">Material · toca para cambiar</p>
        <div class="chips">${chipsMaterial}</div>
        <button class="btn primary wide hab-go" data-accion="empezar">Empezar</button>
      </section>
      </div>

      <div class="grupo inicio-b">

      <button class="disc disc-grande" data-accion="toggle-hoy" aria-expanded="${hoyAbierto}">
        Cambiar para hoy <span class="plus">${hoyAbierto ? "−" : "+"}</span>
      </button>
      ${bloqueHoy}

      <button class="disc disc-grande" data-accion="toggle-otros" aria-expanded="${otrosAbierto}">
        Otros entrenamientos <span class="plus">${otrosAbierto ? "−" : "+"}</span>
      </button>
      ${bloqueOtros}
      </div>
      </div>

      <p class="goal-txt" style="margin-top: auto;">${lineaUltima}</p>

      ${htmlNav("inicio")}
    `;

    if (!animado) {
      animado = true;
      animarEntrada(raiz);
    }
  }

  function crearPlan(u: Usuario): () => Resultado<PlanSesion> {
    const h = habitualDe(u);
    const d = hoy ?? hoyDesde(h);
    return () =>
      generarPlanSeries(
        ctx.catalogo,
        {
          nivel: u.nivel,
          focus: ["fuerza", "cardio", "movilidad"],
          material: [...u.materialPorDefecto],
          bajoImpacto: false,
          molestias: [...u.molestiasPermanentes],
          calentamientoMin: h.calentamientoMin,
          durMin: d.series * d.minutosPorSerie,
          workSec: d.workSec,
          restSec: d.restSec,
          minutosPorVuelta: d.minutosPorSerie,
          vueltas: d.series,
          descansoVueltaSec: h.descansoSerieSec,
          enfoqueId: d.enfoqueId,
          evitarIds: (app.stores.inicio.obtener().ultimaSesion?.ejercicios ?? []).map((x) => x.id),
        },
        { modo: d.modo, repeticiones: d.repeticiones },
        Math.random
      );
  }

  async function guardarMaterial(u: Usuario, material: Material[]): Promise<void> {
    try {
      await app.repos.usuarios.guardar({ ...u, materialPorDefecto: material });
      void app.sync.sincronizar();
    } catch {
      aviso("No se pudo guardar el material.");
    }
    await app.stores.inicio.cargar();
  }

  function repintar(): void {
    pintar(app.stores.inicio.obtener());
  }

  function alPulsar(ev: Event): void {
    const boton = (ev.target as HTMLElement).closest<HTMLElement>("button");
    if (!boton) return;
    if (manejarNav(boton, nav, "inicio")) return;

    const accion = boton.dataset["accion"];
    if (accion === "continuar-sesion") {
      const g = leerSesionActiva();
      if (g) nav.aSesion(g.plan, g.estado);
      return;
    }
    if (accion === "descartar-sesion") {
      borrarSesionActiva();
      repintar();
      return;
    }

    const u = app.stores.inicio.obtener().usuario;
    if (!u) return;
    const h = habitualDe(u);
    hoy ??= hoyDesde(h);
    const d = hoy;

    const matId = boton.dataset["material"];
    if (matId) {
      const mat = MATERIALES_UI.find((x) => x.id === matId);
      if (mat) {
        boton.classList.toggle("on");
        void guardarMaterial(u, alternarMaterialUI(mat, u.materialPorDefecto));
      }
      return;
    }
    if (boton.dataset["minserie"]) { d.minutosPorSerie = Number(boton.dataset["minserie"]); return repintar(); }
    if (boton.dataset["modo"]) { d.modo = boton.dataset["modo"] as Hoy["modo"]; return repintar(); }
    if (boton.dataset["enfoque"]) {
      d.enfoqueId = boton.dataset["enfoque"]!;
      otrosAbierto = esEscritorio();
      repintar();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    switch (accion) {
      case "empezar": {
        const crear = crearPlan(u);
        const res = crear();
        if (!res.ok) { aviso(res.error); return; }
        mostrarDetallePlan(
          ctx.catalogo, res.valor, `${nombreEnfoque(d.enfoqueId)} · ${d.series} × ${d.minutosPorSerie} min`,
          (p) => nav.aSesion(p), crear,
          (nombre, fijo) => app.stores.planes.guardarFijo(u.id, nombre, fijo)
        );
        return;
      }
      case "toggle-hoy": hoyAbierto = !hoyAbierto; return repintar();
      case "toggle-otros": otrosAbierto = !otrosAbierto; return repintar();
      case "series-menos": d.series = Math.max(1, d.series - 1); return repintar();
      case "series-mas": d.series = Math.min(8, d.series + 1); return repintar();
      case "reps-menos": d.repeticiones = Math.max(2, d.repeticiones - 1); return repintar();
      case "reps-mas": d.repeticiones = Math.min(50, d.repeticiones + 1); return repintar();
      case "volver-habitual": hoy = hoyDesde(h); tiemposAbierto = false; return repintar();
      case "tiempos": tiemposAbierto = !tiemposAbierto; return repintar();
      case "trabajo-menos": d.workSec = Math.max(15, d.workSec - 5); return repintar();
      case "trabajo-mas": d.workSec = Math.min(120, d.workSec + 5); return repintar();
      case "descanso-menos": d.restSec = Math.max(0, d.restSec - 5); return repintar();
      case "descanso-mas": d.restSec = Math.min(90, d.restSec + 5); return repintar();
      case "montar": nav.aConfigurador(); return;
    }
  }

  raiz.addEventListener("click", alPulsar);
  // Primero se lanza la carga (marca "cargando" al momento) y luego se
  // suscribe: así no se pinta con el perfil de la visita anterior.
  const carga = app.stores.inicio.cargar();
  const desuscribir = app.stores.inicio.suscribir(pintar);
  void carga;

  return () => {
    desuscribir();
    raiz.removeEventListener("click", alPulsar);
    document.querySelector(".velo")?.remove();
  };
}

/** Olvida lo elegido "para hoy" (tras cambiar el habitual en Ajustes). */
export function reiniciarHoy(): void {
  hoy = null;
}
