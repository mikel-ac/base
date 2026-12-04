import { generarSesion } from "../domain/usecases/generar-sesion.js";
import { candidatosSustitucion, candidatosCualquierZona, buscarEjercicios, } from "../domain/usecases/sustituir-ejercicio.js";
import { ZONA_TRABAJO_ETIQUETA } from "../domain/entities/tipos.js";
import { zonaTrabajoDe } from "../data/overrides.js";
import { aviso, esc, protegerDeArrastre } from "./comunes.js";
import { confirmar, pedirTexto } from "./dialogo.js";
import { planAFijo } from "../domain/usecases/expandir-entrenamiento.js";
import { mostrarDetalleEjercicio, tieneVideo, precargarVideos } from "./detalle-ejercicio.js";
import { abrirSelectorEjercicio } from "./selector-ejercicio.js";
/**
 * LISTA PREVIA de una sesión generada (antes de empezar). Aquí se ajusta:
 *   - tocar el nombre → ficha del ejercicio con su vídeo,
 *   - ⟳ → cambiarlo (misma zona, cualquier zona o buscando por nombre),
 *   - ✕ → quitarlo (bloque principal),
 *   - "+ Añadir un ejercicio" → buscar uno concreto y meterlo,
 *   - "Otra lista" → generar de nuevo, Empezar → al entrenamiento.
 * Los ejercicios por lados (plancha lateral…) van en pareja: se cambian,
 * quitan y añaden siempre los dos lados juntos.
 * Todo es en memoria: si cierras sin empezar, no se guarda nada.
 */
export function mostrarDetallePlan(catalogo, planInicial, titulo, alEmpezar, 
/**
 * Cómo hacer "Otra lista". Sin indicar: sesión corrida con la misma
 * configuración. null: no se ofrece (entrenamientos a medida, cuyos
 * ejercicios los eligió el usuario). Las series pasan su propio generador
 * para que la lista nueva siga siendo de series.
 */
regenerar, 
/** Si se da, aparece "Guardar como plan" (la lista tal cual, con tus cambios). */
guardarComoPlan) {
    let plan = {
        ...planInicial,
        calentamiento: [...planInicial.calentamiento],
        principal: [...planInicial.principal],
    };
    let flash = null;
    const velo = document.createElement("div");
    velo.className = "velo";
    function lista(b) {
        return b === "calentamiento" ? plan.calentamiento : plan.principal;
    }
    /** Posición y tamaño del "grupo" de una fila: 2 si es un ejercicio por lados con su pareja. */
    function grupoDe(l, i) {
        const id = l[i]?.ejercicio.id;
        if (!l[i]?.ejercicio.porLados)
            return { ini: i, n: 1 };
        let k = i;
        while (k > 0 && l[k - 1]?.ejercicio.id === id)
            k--;
        const ini = k + 2 * Math.floor((i - k) / 2);
        const n = l[ini + 1]?.ejercicio.id === id ? 2 : 1;
        return { ini, n };
    }
    function filas(b) {
        const l = lista(b);
        let html = "";
        let num = 0;
        for (let i = 0; i < l.length; i++) {
            const g = grupoDe(l, i);
            if (g.ini !== i)
                continue; // el 2º lado va dentro de la misma fila
            num++;
            const a = l[i];
            const zona = b === "principal" ? ZONA_TRABAJO_ETIQUETA[zonaTrabajoDe(a.ejercicio)] : a.variante.nombre;
            const lados = g.n === 2 ? " · 2 lados" : "";
            const sePuedeQuitar = b === "principal" && l.length > g.n;
            const conFlash = flash && flash.bloque === b && flash.i === i ? " sust-flash" : "";
            html += `
        <li class="fila-ej${conFlash}" data-bloque="${b}" data-i="${i}">
          ${b === "principal" ? `<span class="fila-num">${String(num).padStart(2, "0")}</span>` : ""}
          <button class="fila-nombre" data-ver="${b}:${i}">
            <span class="fila-n">${esc(a.ejercicio.nombre)}</span>
            <span class="fila-s">${esc(zona)}${lados}<span class="fila-video" data-video-id="${esc(a.ejercicio.id)}"></span></span>
          </button>
          <button class="fila-btn sustituir" data-sust="${b}:${i}" aria-label="Cambiar ${esc(a.ejercicio.nombre)}">⟳</button>
          ${b === "principal" ? `<button class="fila-btn quitar" data-quitar="${i}" aria-label="Quitar ${esc(a.ejercicio.nombre)}" ${sePuedeQuitar ? "" : "disabled"}>✕</button>` : ""}
        </li>`;
        }
        return html;
    }
    function resumen() {
        const c = plan.circuito;
        const cal = `${plan.cfg.calentamientoMin} min de calentamiento`;
        if (!c)
            return `${plan.cfg.durMin} min + ${cal} · ${plan.cfg.workSec}/${plan.cfg.restSec}s`;
        const dentro = c.modo === "repeticiones" ? `${c.repeticiones ?? 12} repeticiones` : `${plan.cfg.workSec}/${plan.cfg.restSec}s`;
        return `${c.vueltas} ${c.vueltas === 1 ? "serie" : "series"} · ${cal} · ${dentro}`;
    }
    /** Duración real de cada serie con los ejercicios que quedan. */
    function pistaDuracion() {
        const c = plan.circuito;
        if (!c || c.modo === "repeticiones")
            return "";
        const seg = plan.principal.length * (plan.cfg.workSec + plan.cfg.restSec);
        const min = Math.round((seg / 60) * 10) / 10;
        const txt = Number.isInteger(min) ? `${min}` : min.toFixed(1).replace(".", ",");
        return `<p class="hint">Con ${plan.principal.length} ejercicios, cada serie dura unos ${txt} min.</p>`;
    }
    function render() {
        const c = plan.circuito;
        velo.innerHTML = `
      <div class="panel" role="dialog" aria-label="Lista del entrenamiento">
        <div class="panel-hd">
          <h2>${esc(titulo)}</h2>
          <button class="panel-x" data-accion="cerrar-panel" aria-label="Cerrar">✕</button>
        </div>
        <p class="sub">${esc(resumen())}</p>
        <p class="sub lista-ayuda">Toca un nombre para ver el vídeo · ⟳ cambiar · ✕ quitar</p>
        ${plan.calentamiento.length > 0 ? `<h3>Calentamiento</h3><ol class="lista-ej">${filas("calentamiento")}</ol>` : ""}
        <h3>${c ? `La serie · se repite ${c.vueltas} ${c.vueltas === 1 ? "vez" : "veces"}` : `Entrenamiento (${plan.principal.length})`}</h3>
        <ol class="lista-ej">${filas("principal")}</ol>
        <button class="btn wide anadir-ej" data-accion="anadir">+ Añadir un ejercicio</button>
        ${pistaDuracion()}
        ${guardarComoPlan ? `<button class="link guardar-plan" data-accion="guardar-plan">Guardar esta lista como plan</button>` : ""}
        <div class="row">
          ${regenerar === null ? "" : `<button class="btn" data-accion="regenerar">Otra lista</button>`}
          <button class="btn primary" data-accion="empezar">Empezar</button>
        </div>
      </div>`;
        flash = null;
        marcarSinVideo();
    }
    /** Marca "sin vídeo" en las filas cuyo ejercicio no tiene vídeo (en segundo plano). */
    function marcarSinVideo() {
        for (const span of velo.querySelectorAll("[data-video-id]")) {
            const e = catalogo.find((x) => x.id === span.dataset["videoId"]) ??
                [...plan.calentamiento, ...plan.principal].find((a) => a.ejercicio.id === span.dataset["videoId"])?.ejercicio;
            if (!e)
                continue;
            void tieneVideo(e).then((si) => {
                if (!si && span.isConnected)
                    span.textContent = " · sin vídeo";
            });
        }
    }
    function contexto() {
        return {
            catalogo,
            usados: [...plan.calentamiento, ...plan.principal].map((a) => a.ejercicio.id),
            nivel: plan.cfg.nivel,
            material: plan.cfg.material,
            molestias: plan.cfg.molestias,
            bajoImpacto: plan.cfg.bajoImpacto,
        };
    }
    /** Mete `s` en lugar del grupo [ini, ini+n) (n=0 → insertar al final). */
    function colocar(b, ini, n, s) {
        const nuevo = { ejercicio: s.ejercicio, variante: s.variante };
        const bloque = s.ejercicio.porLados && b === "principal" ? [nuevo, nuevo] : [nuevo];
        const l = [...lista(b)];
        l.splice(ini, n, ...bloque);
        plan = b === "calentamiento" ? { ...plan, calentamiento: l } : { ...plan, principal: l };
        flash = { bloque: b, i: ini };
        render();
    }
    function cambiar(b, i) {
        const l = lista(b);
        const g = grupoDe(l, i);
        const actual = l[g.ini];
        if (!actual)
            return;
        const ctx = contexto();
        abrirSelectorEjercicio({
            titulo: "Cambiar",
            subtitulo: actual.ejercicio.nombre,
            pestanas: b === "principal"
                ? { misma: candidatosSustitucion(actual.ejercicio, ctx), cualquiera: candidatosCualquierZona(actual.ejercicio, ctx) }
                : null,
            buscar: (q) => buscarEjercicios(q, ctx, b, actual.ejercicio.id),
            material: plan.cfg.material,
            textoAccion: "Elegir",
        }, (s) => colocar(b, g.ini, g.n, s));
    }
    function anadir() {
        const ctx = contexto();
        abrirSelectorEjercicio({
            titulo: c() ? "Añadir a la serie" : "Añadir al entrenamiento",
            subtitulo: "",
            pestanas: null,
            buscar: (q) => buscarEjercicios(q, ctx, "principal"),
            material: plan.cfg.material,
            textoAccion: "Añadir",
        }, (s) => colocar("principal", plan.principal.length, 0, s));
    }
    const c = () => !!plan.circuito;
    function quitar(i) {
        const g = grupoDe(plan.principal, i);
        if (plan.principal.length <= g.n)
            return;
        const l = [...plan.principal];
        l.splice(g.ini, g.n);
        plan = { ...plan, principal: l };
        render();
    }
    // Un toque en el fondo cierra, pero solo si es un toque de verdad (no el
    // final de un scroll que acaba sobre el fondo).
    const gesto = protegerDeArrastre(velo);
    function pedirCierre() {
        void confirmar({
            titulo: "¿Descartar esta lista?",
            texto: "Perderás los cambios que hayas hecho aquí.",
            aceptar: "Descartar",
            cancelar: "Seguir revisando",
            peligro: true,
        }).then((ok) => {
            if (ok)
                velo.remove();
        });
    }
    velo.addEventListener("click", (ev) => {
        const objetivo = ev.target;
        if (objetivo === velo) {
            if (gesto.fueArrastre(ev))
                return;
            pedirCierre();
            return;
        }
        const sust = objetivo.closest("[data-sust]");
        if (sust) {
            const [b, i] = sust.dataset["sust"].split(":");
            cambiar(b, Number(i));
            return;
        }
        const q = objetivo.closest("[data-quitar]");
        if (q) {
            quitar(Number(q.dataset["quitar"]));
            return;
        }
        const ver = objetivo.closest("[data-ver]");
        if (ver) {
            const [b, i] = ver.dataset["ver"].split(":");
            const a = lista(b)[Number(i)];
            if (a)
                mostrarDetalleEjercicio(a);
            return;
        }
        const accion = objetivo.closest("[data-accion]")?.dataset["accion"];
        if (accion === "cerrar-panel")
            return pedirCierre();
        if (accion === "anadir")
            return anadir();
        if (accion === "guardar-plan" && guardarComoPlan) {
            void pedirTexto({
                titulo: "Guardar como plan",
                texto: "Se guarda esta lista tal cual, con tus cambios. La tendrás en Planes para repetirla o enviarla.",
                placeholder: "Por ejemplo: Pierna del martes",
                aceptar: "Guardar",
            }).then((nombre) => {
                if (nombre === null)
                    return;
                if (nombre.trim() === "") {
                    aviso("Ponle un nombre al plan.");
                    return;
                }
                guardarComoPlan(nombre.trim(), planAFijo(plan))
                    .then(() => aviso("Guardado en Planes."))
                    .catch(() => aviso("No se pudo guardar el plan."));
            });
            return;
        }
        if (accion === "regenerar") {
            void confirmar({
                titulo: "¿Generar otra lista?",
                texto: "Se creará una lista distinta y se perderán los cambios que hayas hecho.",
                aceptar: "Generar otra",
                cancelar: "Conservar esta",
            }).then((ok) => {
                if (!ok)
                    return;
                const res = regenerar ? regenerar() : generarSesion(catalogo, plan.cfg);
                if (res.ok) {
                    plan = { ...res.valor, calentamiento: [...res.valor.calentamiento], principal: [...res.valor.principal] };
                    render();
                }
                else {
                    aviso(res.error);
                }
            });
            return;
        }
        if (accion === "empezar") {
            velo.remove();
            alEmpezar(plan);
        }
    });
    render();
    document.body.appendChild(velo);
    // Mientras revisas la lista, se van bajando los vídeos de la sesión.
    window.setTimeout(() => void precargarVideos([...plan.calentamiento, ...plan.principal].map((a) => a.ejercicio)), 800);
}
