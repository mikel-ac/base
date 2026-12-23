import { generarSesion } from "../domain/usecases/generar-sesion.js";
import { candidatosSustitucion, candidatosCualquierZona, buscarEjercicios, } from "../domain/usecases/sustituir-ejercicio.js";
import { ZONA_TRABAJO_ETIQUETA } from "../domain/entities/tipos.js";
import { zonaTrabajoDe } from "../data/overrides.js";
import { activarReordenar } from "./reordenar.js";
import { aviso, esc, protegerDeArrastre } from "./comunes.js";
import { confirmar, pedirTexto } from "./dialogo.js";
import { planAFijo } from "../domain/usecases/expandir-entrenamiento.js";
import { mostrarDetalleEjercicio, tieneVideo, precargarVideos } from "./detalle-ejercicio.js";
import { abrirSelectorEjercicio } from "./selector-ejercicio.js";
import { ejerciciosPorVuelta, generarPlanSeries } from "../domain/usecases/generar-circuito.js";
import { materialOk } from "../domain/usecases/filtros.js";
/**
 * BORRADOR DE LA LISTA PREVIA: mientras la ajustas se guarda en el móvil.
 * Si recargas o se cierra la app, al volver se ofrece seguir con ella.
 * Se borra al empezar el entrenamiento o al descartar la lista.
 */
const CLAVE_BORRADOR = "base.lista_previa";
function guardarBorrador(b) {
    try {
        localStorage.setItem(CLAVE_BORRADOR, JSON.stringify(b));
    }
    catch { /* sin espacio: no pasa nada */ }
}
function borrarBorrador() {
    try {
        localStorage.removeItem(CLAVE_BORRADOR);
    }
    catch { /* nada */ }
}
/** Borrador pendiente (de menos de 2 días), o null. */
export function leerBorradorLista() {
    try {
        const b = JSON.parse(localStorage.getItem(CLAVE_BORRADOR) ?? "null");
        if (!b?.plan?.principal || Date.now() - (b.ts ?? 0) > 2 * 86400000)
            return null;
        return b;
    }
    catch {
        return null;
    }
}
export { borrarBorrador as descartarBorradorLista };
/**
 * Vuelve a abrir la lista que estabas ajustando. Los ejercicios se toman del
 * catálogo actual (por si cambiaron); los que ya no existan se quedan como estaban.
 */
export function reabrirBorradorLista(catalogo, b, alEmpezar, guardarComoPlan) {
    const porId = new Map(catalogo.map((e) => [e.id, e]));
    const fresco = (a) => ({ ...a, ejercicio: porId.get(a.ejercicio.id) ?? a.ejercicio });
    const plan = { ...b.plan, calentamiento: b.plan.calentamiento.map(fresco), principal: b.plan.principal.map(fresco) };
    const c = plan.circuito;
    const regen = b.regen === "no" ? null
        : b.regen === "series" && c
            ? () => generarPlanSeries(catalogo, {
                ...plan.cfg,
                minutosPorVuelta: c.minutosPorVuelta ?? Math.round(plan.cfg.durMin / Math.max(1, c.vueltas)),
                vueltas: c.vueltas,
                descansoVueltaSec: c.descansoVueltaSec,
                ...(c.enfoqueId ? { enfoqueId: c.enfoqueId } : {}),
            }, { modo: c.modo, ...(c.repeticiones ? { repeticiones: c.repeticiones } : {}) }, Math.random)
            : undefined;
    mostrarDetallePlan(catalogo, plan, b.titulo, alEmpezar, regen, b.conGuardar ? guardarComoPlan : undefined);
}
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
          <button class="fila-asa" data-asa aria-label="Arrastrar para mover ${esc(a.ejercicio.nombre)}">⠿</button>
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
      <div class="panel panel-lista" role="dialog" aria-label="Lista del entrenamiento">
        <div class="panel-hd">
          <h2>${esc(titulo)}</h2>
          <button class="panel-x" data-accion="cerrar-panel" aria-label="Cerrar">✕</button>
        </div>
        <p class="sub">${esc(resumen())}</p>
        <p class="sub lista-ayuda">Toca un nombre para ver el vídeo · ⠿ mover · ⟳ cambiar · ✕ quitar</p>
        <div class="lista-cols">
        ${plan.calentamiento.length > 0 ? `<div><h3>Calentamiento</h3><ol class="lista-ej" data-lista="calentamiento">${filas("calentamiento")}</ol></div>` : ""}
        <div>
        <h3>${c ? `La serie · se repite ${c.vueltas} ${c.vueltas === 1 ? "vez" : "veces"}` : `Entrenamiento (${plan.principal.length})`}</h3>
        <ol class="lista-ej" data-lista="principal">${filas("principal")}</ol>
        <button class="btn wide anadir-ej" data-accion="anadir">+ Añadir un ejercicio</button>
        ${(() => {
            const objetivo = objetivoSerie();
            const faltan = objetivo - plan.principal.length;
            return faltan > 0
                ? `<div class="faltan"><span>${faltan === 1 ? "Falta 1 ejercicio" : `Faltan ${faltan} ejercicios`} para completar la serie de ${plan.circuito?.minutosPorVuelta} min.</span><button class="link" data-accion="rellenar">Completar</button></div>`
                : pistaDuracion();
        })()}
        </div>
        </div>
        ${guardarComoPlan ? `<button class="link guardar-plan" data-accion="guardar-plan">Guardar esta lista como plan</button>` : ""}
        <div class="row">
          ${regenerar === null ? "" : `<button class="btn" data-accion="regenerar">Otra lista</button>`}
          <button class="btn primary" data-accion="empezar">Empezar</button>
        </div>
      </div>`;
        flash = null;
        marcarSinVideo();
        guardarBorrador({
            plan,
            titulo,
            regen: regenerar === null ? "no" : plan.circuito ? "series" : "corrida",
            conGuardar: !!guardarComoPlan,
            ts: Date.now(),
        });
    }
    /** Ejercicios que debería tener la serie según sus minutos (0 = no aplica). */
    function objetivoSerie() {
        const c = plan.circuito;
        if (!c || c.modo === "repeticiones" || !c.minutosPorVuelta)
            return 0;
        return ejerciciosPorVuelta(c.minutosPorVuelta, plan.cfg.workSec, plan.cfg.restSec);
    }
    /** Completa la serie con ejercicios que tengas material para hacer y no estén ya. */
    function rellenar() {
        const objetivo = objetivoSerie();
        const ctx = contexto();
        const usados = new Set(plan.principal.map((a) => a.ejercicio.id));
        const opciones = buscarEjercicios("", ctx, "principal")
            .filter((s) => !usados.has(s.ejercicio.id) && !s.ejercicio.porLados && materialOk(s.ejercicio, plan.cfg.material) && s.ejercicio.tipo !== "movilidad")
            .sort(() => Math.random() - 0.5);
        const l = [...plan.principal];
        for (const s of opciones) {
            if (l.length >= objetivo)
                break;
            l.push({ ejercicio: s.ejercicio, variante: s.variante });
        }
        plan = { ...plan, principal: l };
        render();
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
    /** Mueve la fila `desde` a la posición `hasta` (los dos lados van juntos). */
    function mover(b, desde, hasta) {
        const l = lista(b);
        const grupos = [];
        for (let i = 0; i < l.length;) {
            const g = grupoDe(l, i);
            grupos.push(l.slice(g.ini, g.ini + g.n));
            i = g.ini + g.n;
        }
        const [movido] = grupos.splice(desde, 1);
        if (movido)
            grupos.splice(hasta, 0, movido);
        const nueva = grupos.flat();
        plan = b === "calentamiento" ? { ...plan, calentamiento: nueva } : { ...plan, principal: nueva };
        const panel = velo.querySelector(".panel");
        const y = panel?.scrollTop ?? 0;
        render();
        velo.querySelector(".panel")?.scrollTo(0, y); // que no salte arriba al soltar
    }
    const quitarArrastre = activarReordenar(velo, { fila: ".fila-ej", lista: ".lista-ej" }, (l, desde, hasta) => mover(l.dataset["lista"], desde, hasta));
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
            if (ok) {
                borrarBorrador();
                quitarArrastre();
                velo.remove();
            }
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
        if (accion === "rellenar")
            return rellenar();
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
            borrarBorrador();
            quitarArrastre();
            velo.remove();
            alEmpezar(plan);
        }
    });
    render();
    document.body.appendChild(velo);
    // Mientras revisas la lista, se van bajando los vídeos de la sesión.
    window.setTimeout(() => void precargarVideos([...plan.calentamiento, ...plan.principal].map((a) => a.ejercicio)), 800);
}
