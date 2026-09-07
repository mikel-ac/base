import { esEntrenamientoFijo } from "../domain/entities/plan-guardado.js";
import { zonaTrabajoDe } from "../data/overrides.js";
import { cargarCatalogo } from "../data/seed/cargar-catalogo.js";
import { ZONA_TRABAJO_ETIQUETA, TODOS_MATERIALES, MATERIAL_ETIQUETA } from "../domain/entities/tipos.js";
import { uuid } from "../core/util.js";
import { candidatosSustitucion } from "../domain/usecases/sustituir-ejercicio.js";
import { abrirSelectorSustitucion } from "./selector-sustitucion.js";
import { animarEntrada, aviso, esc } from "./comunes.js";
const LIMITES = { min: 5, max: 120, paso: 5 };
function nuevaLinea(ejercicioId) {
    return { lineaId: uuid(), ejercicioId };
}
export function montarDisenador(ctx, nav, planExistente) {
    const { raiz, app } = ctx;
    // Catálogo VIVO (incluye ediciones y ejercicios propios del Gestor hechos
    // en esta misma sesión), no el que se cargó al arrancar la app.
    const catalogo = cargarCatalogo();
    const porId = new Map(catalogo.map((e) => [e.id, e]));
    // --- estado del borrador (en memoria hasta pulsar Guardar) ---
    const editId = planExistente?.id;
    let nombre = planExistente?.nombre ?? "";
    let workSec = 40;
    let restSec = 20;
    let calentamiento = [];
    let principal = [];
    if (planExistente && esEntrenamientoFijo(planExistente)) {
        workSec = planExistente.fijo.workSec;
        restSec = planExistente.fijo.restSec;
        // Copias nuevas para no mutar el guardado hasta confirmar.
        calentamiento = planExistente.fijo.calentamiento.map((l) => ({ ...l }));
        principal = planExistente.fijo.principal.map((l) => ({ ...l }));
    }
    // --- circuito: "principal" pasa a ser UNA VUELTA que se repite ---
    let circuito = false;
    let vueltas = 3;
    let descansoVueltaSec = 60;
    let modoCircuito = "tiempo";
    let repeticiones = 12;
    if (planExistente && esEntrenamientoFijo(planExistente) && planExistente.fijo.circuito) {
        const c = planExistente.fijo.circuito;
        circuito = true;
        vueltas = c.vueltas;
        descansoVueltaSec = c.descansoVueltaSec;
        modoCircuito = c.modo;
        repeticiones = c.repeticiones ?? 12;
    }
    let usuario = null;
    let animado = false;
    // --- selector de ejercicios (overlay) ---
    let selectorBloque = null;
    let selBusca = "";
    let selFiltro = "todos";
    // Material disponible al diseñar: si no hay ninguno marcado, no se filtra por
    // material (se muestran todos). Si hay alguno, solo se ofrecen ejercicios
    // realizables con ESE material (o que no requieran nada).
    const materialDisponible = new Set();
    raiz.classList.add("sin-nav");
    // ---------- helpers de dominio (para pintar y contar) ----------
    function lista(b) {
        return b === "calentamiento" ? calentamiento : principal;
    }
    /** Nº de huecos reales que ocupa una línea (unilateral = 2). */
    function huecos(linea) {
        const e = porId.get(linea.ejercicioId);
        return e?.porLados ? 2 : 1;
    }
    function totalHuecos() {
        const cuenta = (arr) => arr.reduce((s, l) => s + huecos(l), 0);
        return cuenta(calentamiento) + cuenta(principal);
    }
    function minutosEstimados() {
        const seg = totalHuecos() * (workSec + restSec);
        if (!circuito)
            return Math.max(0, Math.round(seg / 60));
        // En circuito, `principal` es UNA vuelta: se repite, y se suma el
        // descanso entre vueltas (vueltas - 1 descansos, no uno de más al final).
        const segCalentamiento = calentamiento.reduce((s, l) => s + huecos(l), 0) * (workSec + restSec);
        const segVuelta = principal.reduce((s, l) => s + huecos(l), 0) * (workSec + restSec);
        const segDescansos = Math.max(0, vueltas - 1) * descansoVueltaSec;
        return Math.max(0, Math.round((segCalentamiento + segVuelta * vueltas + segDescansos) / 60));
    }
    function idsEnUso() {
        const s = new Set();
        for (const l of [...calentamiento, ...principal])
            s.add(l.ejercicioId);
        return s;
    }
    // ---------- pintado de una fila de ejercicio del entrenamiento ----------
    function filaLinea(b, linea, indice) {
        const e = porId.get(linea.ejercicioId);
        const nombreEj = e ? esc(e.nombre) : "(ejercicio eliminado)";
        const sub = e
            ? `${ZONA_TRABAJO_ETIQUETA[zonaTrabajoDe(e)]}${e.porLados ? " · por lados" : ""}`
            : "ya no está en el catálogo";
        return `
      <div class="ds-item" data-bloque="${b}" data-indice="${indice}" data-linea="${esc(linea.lineaId)}">
        <button class="ds-asa" data-asa aria-label="Arrastrar para reordenar">⠿</button>
        <div class="ds-item-main">
          <div class="ds-item-nombre">${nombreEj}</div>
          <div class="ds-item-sub">${esc(sub)}</div>
        </div>
        ${e ? `<button class="ds-sust" data-sustituir aria-label="Sustituir por otro ejercicio" title="Sustituir">⟳</button>` : ""}
        <button class="ds-quitar" data-quitar aria-label="Quitar del entrenamiento">✕</button>
      </div>`;
    }
    function htmlBloque(b, titulo) {
        const arr = lista(b);
        const filas = arr.map((l, i) => filaLinea(b, l, i)).join("");
        const vacio = arr.length === 0
            ? `<p class="ds-vacio">${b === "calentamiento" ? "Sin calentamiento (opcional)." : "Aún no has añadido ejercicios."}</p>`
            : "";
        return `
      <p class="lbl ds-blabel">${esc(titulo)} · ${arr.length}</p>
      <div class="ds-lista" data-lista="${b}">${filas}${vacio}</div>
      <button class="ds-add" data-add="${b}">＋ Añadir ejercicio</button>`;
    }
    // ---------- pantalla principal del diseñador ----------
    function pintar() {
        raiz.innerHTML = `
      <button class="back" data-accion="volver">← Planes</button>
      <h1 class="scr-title">${editId ? "Editar entrenamiento" : "Diseñar entrenamiento"}</h1>

      <input id="ds-nombre" class="field" type="text" placeholder="Nombre del entrenamiento…"
             value="${esc(nombre)}" autocomplete="off" style="margin-top:4px" />

      <div>
        <p class="lbl" style="margin-top:14px">Tipo de sesión</p>
        <div class="seg">
          <button data-modo-diseno="corrida" class="${!circuito ? "on" : ""}">Sesión corrida</button>
          <button data-modo-diseno="circuito" class="${circuito ? "on" : ""}">Por circuito</button>
        </div>
        <p class="hint">${circuito
            ? "Diseñas UNA vuelta con los ejercicios que elijas; se repite las veces que digas."
            : "Los ejercicios que añadas se hacen una vez, en el orden que los pongas."}</p>
      </div>

      ${circuito
            ? `
        <div class="ds-tiempos">
          <div class="stp" style="justify-content:space-between; display:flex; align-items:center;">
            <div><div class="nm">Vueltas</div><div class="hint">veces que repites la vuelta</div></div>
            <div class="stp-c">
              <button data-accion="ds-vueltas-menos" aria-label="Menos vueltas">−</button>
              <span class="v">${vueltas}</span>
              <button data-accion="ds-vueltas-mas" aria-label="Más vueltas">+</button>
            </div>
          </div>
          <p class="lbl" style="margin-top:12px">Descanso entre vueltas</p>
          <div class="chips">${[30, 45, 60, 90, 120].map((d) => `<button class="chip ${descansoVueltaSec === d ? "on" : ""}" data-ds-descvuelta="${d}">${d}s</button>`).join("")}</div>
          <p class="lbl" style="margin-top:12px">Dentro de la vuelta</p>
          <div class="chips">
            <button class="chip ${modoCircuito === "tiempo" ? "on" : ""}" data-ds-modocirc="tiempo">Por tiempo</button>
            <button class="chip ${modoCircuito === "repeticiones" ? "on" : ""}" data-ds-modocirc="repeticiones">Por repeticiones</button>
          </div>
          ${modoCircuito === "repeticiones"
                ? `<div class="stp" style="justify-content:space-between; display:flex; align-items:center; margin-top:10px">
                   <div><div class="nm">Repeticiones</div><div class="hint">avanzas tú con "Hecho"</div></div>
                   <div class="stp-c">
                     <button data-accion="ds-reps-menos" aria-label="Menos repeticiones">−</button>
                     <span class="v">${repeticiones}</span>
                     <button data-accion="ds-reps-mas" aria-label="Más repeticiones">+</button>
                   </div>
                 </div>`
                : ""}
        </div>`
            : ""}

      <div class="ds-tiempos">
        <div class="frow">
          <span class="nm">Trabajo</span>
          <div class="stp">
            <button data-tiempo="workSec" data-dir="-" aria-label="Menos trabajo">−</button>
            <span class="v" id="ds-work">${workSec} s</span>
            <button data-tiempo="workSec" data-dir="+" aria-label="Más trabajo">+</button>
          </div>
        </div>
        ${circuito && modoCircuito === "repeticiones"
            ? ""
            : `<div class="frow">
                <span class="nm">Descanso</span>
                <div class="stp">
                  <button data-tiempo="restSec" data-dir="-" aria-label="Menos descanso">−</button>
                  <span class="v" id="ds-rest">${restSec} s</span>
                  <button data-tiempo="restSec" data-dir="+" aria-label="Más descanso">+</button>
                </div>
              </div>`}
        <div class="frow">
          <span class="nm">Duración estimada</span>
          <span class="v ds-total" id="ds-total">~${minutosEstimados()} min</span>
        </div>
      </div>

      <div id="ds-cal">${htmlBloque("calentamiento", "Calentamiento")}</div>
      <div id="ds-prin">${htmlBloque("principal", circuito ? "La vuelta" : "Principal")}</div>

      <button class="btn primary wide" data-accion="guardar" style="margin-top:18px">Guardar entrenamiento</button>
      <p class="hint" style="text-align:center;margin-top:10px">
        La dificultad de cada ejercicio se ajusta a tu nivel actual al usarlo. Los unilaterales se hacen a los dos lados.
      </p>
    `;
        if (!animado) {
            animado = true;
            animarEntrada(raiz);
        }
    }
    /** Repinta solo los bloques + totales (tras añadir/quitar/reordenar), sin
        recrear los campos de texto para no perder el foco/el cursor del nombre. */
    function refrescarBloques() {
        const cal = raiz.querySelector("#ds-cal");
        const pri = raiz.querySelector("#ds-prin");
        const tot = raiz.querySelector("#ds-total");
        if (cal)
            cal.innerHTML = htmlBloque("calentamiento", "Calentamiento");
        if (pri)
            pri.innerHTML = htmlBloque("principal", "Principal");
        if (tot)
            tot.textContent = `~${minutosEstimados()} min`;
    }
    // ---------- selector de ejercicios (overlay) ----------
    function candidatosSelector() {
        const q = selBusca.trim().toLowerCase();
        return catalogo.filter((e) => {
            if (q && !e.nombre.toLowerCase().includes(q))
                return false;
            // Material disponible: si hay restricción, el ejercicio debe poder hacerse
            // con lo que tienes (todos sus materiales están disponibles, o no requiere).
            if (materialDisponible.size > 0 && !e.materiales.every((m) => materialDisponible.has(m)))
                return false;
            if (selFiltro === "todos")
                return true;
            if (selFiltro === "calentamiento")
                return e.tipo === "calentamiento";
            return zonaTrabajoDe(e) === selFiltro;
        });
    }
    function subCandidato(e, yaEsta) {
        const mat = e.materiales.length > 0 ? " · " + e.materiales.map((m) => MATERIAL_ETIQUETA[m]).join(", ") : "";
        return `${esc(ZONA_TRABAJO_ETIQUETA[zonaTrabajoDe(e)])}${e.porLados ? " · por lados" : ""}${esc(mat)}${yaEsta ? " · ya en el entrenamiento" : ""}`;
    }
    function pintarSelector() {
        document.querySelector(".velo")?.remove();
        if (!selectorBloque)
            return;
        const b = selectorBloque;
        const usados = idsEnUso();
        const cs = candidatosSelector();
        const filtros = b === "calentamiento"
            ? [
                { clave: "todos", texto: "Todos" },
                { clave: "calentamiento", texto: "Calentamiento" },
            ]
            : [
                { clave: "todos", texto: "Todos" },
                { clave: "core", texto: "Core" },
                { clave: "pierna_gluteo", texto: "Pierna" },
                { clave: "tren_superior", texto: "Tren sup." },
                { clave: "movilidad", texto: "Movilidad" },
                { clave: "global", texto: "Global" },
            ];
        const chips = filtros
            .map((f) => `<button class="chip ${f.clave === selFiltro ? "on" : ""}" data-selfiltro="${f.clave}">${f.texto}</button>`)
            .join("");
        const chipsMat = TODOS_MATERIALES.map((m) => `<button class="chip ${materialDisponible.has(m) ? "on" : ""}" data-selmat="${m}">${MATERIAL_ETIQUETA[m]}</button>`).join("");
        const filas = cs.length === 0
            ? `<p class="hint" style="margin-top:12px">Ningún ejercicio con esos criterios.</p>`
            : cs
                .map((e) => {
                const yaEsta = usados.has(e.id);
                return `
                <button class="ds-cand ${yaEsta ? "usado" : ""}" data-cand="${esc(e.id)}">
                  <div class="ds-item-main">
                    <div class="ds-item-nombre">${esc(e.nombre)}</div>
                    <div class="ds-item-sub">${subCandidato(e, yaEsta)}</div>
                  </div>
                  <span class="ds-cand-add">＋</span>
                </button>`;
            })
                .join("");
        const velo = document.createElement("div");
        velo.className = "velo";
        velo.innerHTML = `
      <div class="panel ds-selector" role="dialog" aria-label="Añadir ejercicio">
        <h2>Añadir a ${b === "calentamiento" ? "calentamiento" : "principal"}</h2>
        <input id="ds-selbuscar" class="field" type="search" placeholder="Buscar por nombre…"
               value="${esc(selBusca)}" autocomplete="off" />
        <div class="chips" style="margin-top:10px">${chips}</div>
        <details class="ds-matdisp"${materialDisponible.size > 0 ? " open" : ""}>
          <summary>Material disponible${materialDisponible.size > 0 ? ` · ${materialDisponible.size}` : ""}</summary>
          <div class="chips" style="margin-top:8px">${chipsMat}</div>
          <p class="hint" style="margin-top:6px">Si marcas material, solo se ofrecen ejercicios que puedas hacer con eso (los que no necesitan nada salen siempre).</p>
        </details>
        <div class="ds-candlista">${filas}</div>
        <div class="row"><button class="btn wide" data-accion="cerrar-sel">Hecho</button></div>
      </div>`;
        document.body.appendChild(velo);
        const buscar = velo.querySelector("#ds-selbuscar");
        buscar?.addEventListener("input", () => {
            selBusca = buscar.value;
            // Repintar solo la lista para no perder el foco del buscador.
            const cont = velo.querySelector(".ds-candlista");
            if (!cont)
                return;
            const usados2 = idsEnUso();
            const cs2 = candidatosSelector();
            cont.innerHTML =
                cs2.length === 0
                    ? `<p class="hint" style="margin-top:12px">Ningún ejercicio con esos criterios.</p>`
                    : cs2
                        .map((e) => {
                        const yaEsta = usados2.has(e.id);
                        return `
                  <button class="ds-cand ${yaEsta ? "usado" : ""}" data-cand="${esc(e.id)}">
                    <div class="ds-item-main">
                      <div class="ds-item-nombre">${esc(e.nombre)}</div>
                      <div class="ds-item-sub">${subCandidato(e, yaEsta)}</div>
                    </div>
                    <span class="ds-cand-add">＋</span>
                  </button>`;
                    })
                        .join("");
        });
        velo.addEventListener("click", (ev) => {
            const objetivo = ev.target;
            if (objetivo === velo || objetivo.closest("[data-accion='cerrar-sel']")) {
                cerrarSelector();
                return;
            }
            const cand = objetivo.closest("[data-cand]");
            if (cand) {
                const id = cand.dataset["cand"];
                // Se permite añadir aunque ya esté (duplicados intencionados).
                lista(b).push(nuevaLinea(id));
                refrescarBloques();
                // Marcar la fila como "usado" al vuelo (sin cerrar el selector).
                cand.classList.add("usado");
                const sub = cand.querySelector(".ds-item-sub");
                if (sub && !sub.textContent?.includes("ya en el entrenamiento")) {
                    sub.textContent = `${sub.textContent} · ya en el entrenamiento`;
                }
                return;
            }
            const chip = objetivo.closest("[data-selfiltro]");
            if (chip) {
                selFiltro = chip.dataset["selfiltro"];
                pintarSelector();
                return;
            }
            const chipMat = objetivo.closest("[data-selmat]");
            if (chipMat) {
                const m = chipMat.dataset["selmat"];
                if (materialDisponible.has(m))
                    materialDisponible.delete(m);
                else
                    materialDisponible.add(m);
                pintarSelector();
                return;
            }
        });
    }
    function abrirSelector(b) {
        selectorBloque = b;
        selBusca = "";
        selFiltro = b === "calentamiento" ? "calentamiento" : "todos";
        pintarSelector();
    }
    function cerrarSelector() {
        selectorBloque = null;
        document.querySelector(".velo")?.remove();
    }
    // ---------- arrastrar para reordenar (Pointer Events, táctil + ratón) ----------
    let arrastre = null;
    function iniciarArrastre(ev, asa) {
        const fila = asa.closest(".ds-item");
        if (!fila)
            return;
        const b = fila.dataset["bloque"];
        const contenedor = raiz.querySelector(`.ds-lista[data-lista="${b}"]`);
        if (!contenedor)
            return;
        const indice = Number(fila.dataset["indice"]);
        const rect = fila.getBoundingClientRect();
        const fantasma = fila.cloneNode(true);
        fantasma.classList.add("ds-fantasma");
        fantasma.style.width = `${rect.width}px`;
        fantasma.style.left = `${rect.left}px`;
        fantasma.style.top = `${rect.top}px`;
        document.body.appendChild(fantasma);
        fila.classList.add("ds-arrastrando");
        arrastre = {
            bloque: b,
            desdeIndice: indice,
            fila,
            fantasma,
            contenedor,
            offsetY: ev.clientY - rect.top,
        };
        asa.setPointerCapture(ev.pointerId);
        ev.preventDefault();
    }
    function moverArrastre(ev) {
        if (!arrastre)
            return;
        arrastre.fantasma.style.top = `${ev.clientY - arrastre.offsetY}px`;
        // Encontrar sobre qué fila está el puntero dentro del mismo bloque.
        const filas = Array.from(arrastre.contenedor.querySelectorAll(".ds-item:not(.ds-arrastrando)"));
        let insertarAntesDe = null;
        for (const f of filas) {
            const r = f.getBoundingClientRect();
            if (ev.clientY < r.top + r.height / 2) {
                insertarAntesDe = f;
                break;
            }
        }
        if (insertarAntesDe)
            arrastre.contenedor.insertBefore(arrastre.fila, insertarAntesDe);
        else
            arrastre.contenedor.appendChild(arrastre.fila);
    }
    function soltarArrastre() {
        if (!arrastre)
            return;
        const { bloque, desdeIndice, fila, fantasma, contenedor } = arrastre;
        fantasma.remove();
        fila.classList.remove("ds-arrastrando");
        // Nuevo índice = posición del elemento arrastrado entre las filas del DOM.
        const filas = Array.from(contenedor.querySelectorAll(".ds-item"));
        const hasta = filas.indexOf(fila);
        arrastre = null;
        if (hasta < 0 || hasta === desdeIndice) {
            refrescarBloques();
            return;
        }
        const arr = lista(bloque);
        const [movida] = arr.splice(desdeIndice, 1);
        if (movida)
            arr.splice(hasta, 0, movida);
        refrescarBloques();
    }
    // ---------- steppers ----------
    function ajustarTiempo(campo, dir) {
        const delta = dir === "+" ? LIMITES.paso : -LIMITES.paso;
        // El descanso puede bajar a 0 (sin descanso); el trabajo tiene mínimo.
        const min = campo === "restSec" ? 0 : LIMITES.min;
        const actual = campo === "workSec" ? workSec : restSec;
        const nuevo = Math.max(min, Math.min(LIMITES.max, actual + delta));
        if (campo === "workSec")
            workSec = nuevo;
        else
            restSec = nuevo;
        const spanW = raiz.querySelector("#ds-work");
        const spanR = raiz.querySelector("#ds-rest");
        if (spanW)
            spanW.textContent = `${workSec} s`;
        if (spanR)
            spanR.textContent = `${restSec} s`;
        const tot = raiz.querySelector("#ds-total");
        if (tot)
            tot.textContent = `~${minutosEstimados()} min`;
    }
    // ---------- guardar ----------
    async function guardar() {
        if (!usuario)
            return;
        if (principal.length === 0) {
            aviso(circuito ? "Añade al menos un ejercicio a la vuelta." : "Añade al menos un ejercicio al bloque principal.");
            return;
        }
        const campoNombre = raiz.querySelector("#ds-nombre");
        const n = (campoNombre?.value ?? nombre).trim();
        const fijo = {
            workSec,
            restSec,
            calentamiento: calentamiento.map((l) => ({ ...l })),
            principal: principal.map((l) => ({ ...l })),
            ...(circuito
                ? {
                    circuito: {
                        vueltas,
                        descansoVueltaSec,
                        modo: modoCircuito,
                        ...(modoCircuito === "repeticiones" ? { repeticiones } : {}),
                    },
                }
                : {}),
        };
        try {
            await app.stores.planes.guardarFijo(usuario.id, n, fijo, editId);
            aviso(editId ? "Entrenamiento actualizado." : "Entrenamiento guardado.");
            nav.aPlanes();
        }
        catch {
            aviso("No se pudo guardar el entrenamiento.");
        }
    }
    // ---------- eventos ----------
    function alPulsar(ev) {
        const objetivo = ev.target;
        const stepper = objetivo.closest("[data-tiempo]");
        if (stepper) {
            ajustarTiempo(stepper.dataset["tiempo"], stepper.dataset["dir"]);
            return;
        }
        const add = objetivo.closest("[data-add]");
        if (add) {
            abrirSelector(add.dataset["add"]);
            return;
        }
        const sustituir = objetivo.closest("[data-sustituir]");
        if (sustituir) {
            const fila = sustituir.closest(".ds-item");
            if (fila) {
                const b = fila.dataset["bloque"];
                const i = Number(fila.dataset["indice"]);
                const linea = lista(b)[i];
                const actual = linea ? porId.get(linea.ejercicioId) : undefined;
                if (linea && actual) {
                    const usados = [...calentamiento, ...principal].map((l) => l.ejercicioId);
                    const cands = candidatosSustitucion(actual, {
                        catalogo,
                        usados,
                        nivel: usuario?.nivel ?? 2,
                        material: usuario?.materialPorDefecto ?? [],
                        molestias: usuario?.molestiasPermanentes ?? [],
                        bajoImpacto: false,
                    });
                    if (cands.length === 0) {
                        aviso("No hay ningún ejercicio alternativo disponible.");
                    }
                    else {
                        abrirSelectorSustitucion(actual.nombre, cands, (elegido) => {
                            // Conserva el mismo lineaId (sigue siendo "esta línea").
                            linea.ejercicioId = elegido.ejercicio.id;
                            refrescarBloques();
                        });
                    }
                }
            }
            return;
        }
        const quitar = objetivo.closest("[data-quitar]");
        if (quitar) {
            const fila = quitar.closest(".ds-item");
            if (fila) {
                const b = fila.dataset["bloque"];
                const i = Number(fila.dataset["indice"]);
                lista(b).splice(i, 1);
                refrescarBloques();
            }
            return;
        }
        const modoDiseno = objetivo.closest("[data-modo-diseno]");
        if (modoDiseno) {
            circuito = modoDiseno.dataset["modoDiseno"] === "circuito";
            pintar();
            return;
        }
        const descVuelta = objetivo.closest("[data-ds-descvuelta]");
        if (descVuelta) {
            descansoVueltaSec = Number(descVuelta.dataset["dsDescvuelta"]);
            pintar();
            return;
        }
        const modoCirc = objetivo.closest("[data-ds-modocirc]");
        if (modoCirc) {
            modoCircuito = modoCirc.dataset["dsModocirc"];
            pintar();
            return;
        }
        const accion = objetivo.closest("[data-accion]")?.dataset["accion"];
        if (accion === "ds-vueltas-menos") {
            vueltas = Math.max(1, vueltas - 1);
            pintar();
            return;
        }
        if (accion === "ds-vueltas-mas") {
            vueltas = Math.min(10, vueltas + 1);
            pintar();
            return;
        }
        if (accion === "ds-reps-menos") {
            repeticiones = Math.max(2, repeticiones - 1);
            pintar();
            return;
        }
        if (accion === "ds-reps-mas") {
            repeticiones = Math.min(50, repeticiones + 1);
            pintar();
            return;
        }
        if (accion === "volver") {
            // Recordar el nombre escrito por si el usuario vuelve (no persiste, pero
            // evita perder el texto si navega sin querer). Aquí simplemente salimos.
            nav.aPlanes();
        }
        else if (accion === "guardar") {
            void guardar();
        }
    }
    function alPointerDown(ev) {
        const asa = ev.target.closest("[data-asa]");
        if (asa)
            iniciarArrastre(ev, asa);
    }
    function alNombreInput(ev) {
        nombre = ev.target.value;
    }
    pintar();
    raiz.addEventListener("click", alPulsar);
    raiz.addEventListener("pointerdown", alPointerDown);
    raiz.addEventListener("pointermove", moverArrastre);
    raiz.addEventListener("pointerup", soltarArrastre);
    raiz.addEventListener("pointercancel", soltarArrastre);
    raiz.addEventListener("input", (ev) => {
        if (ev.target.id === "ds-nombre")
            alNombreInput(ev);
    });
    void (async () => {
        usuario = await app.repos.usuarios.obtenerActivo();
        // La lista de planes debe estar cargada para que guardarFijo pueda
        // localizar el plan al editar (conserva creadoEn).
        if (app.stores.planes.obtener().planes.length === 0) {
            await app.stores.planes.cargar(usuario.id);
        }
    })();
    return () => {
        raiz.classList.remove("sin-nav");
        raiz.removeEventListener("click", alPulsar);
        raiz.removeEventListener("pointerdown", alPointerDown);
        raiz.removeEventListener("pointermove", moverArrastre);
        raiz.removeEventListener("pointerup", soltarArrastre);
        raiz.removeEventListener("pointercancel", soltarArrastre);
        document.querySelector(".velo")?.remove();
        document.querySelector(".ds-fantasma")?.remove();
    };
}
