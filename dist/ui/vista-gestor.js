import { ZONAS_TRABAJO, ZONA_TRABAJO_ETIQUETA, MATERIALES_UI, materialUIActivo, alternarMaterialUI, textoMaterial } from "../domain/entities/tipos.js";
import { animarEntrada, aviso, esc, esEscritorio, mqEscritorio } from "./comunes.js";
import { guardarOverride, zonaTrabajoDe, esAnadido, crearEjercicioUsuario, actualizarAnadido, eliminarEjercicio, patronDesde, exportarTextos, importarTextos, } from "../data/overrides.js";
import { tieneVideo } from "./detalle-ejercicio.js";
import { leerTokenGithub, subirVideoGithub, nombreArchivoPara, parecido } from "../data/github-media.js";
import { leerOcultos, fijarOcultos } from "../data/ocultos.js";
import { urlMediaUsuario, guardarMediaUsuario, borrarMediaUsuario, exportarMedios, importarMedios } from "../data/media-usuario.js";
import { leerColoresGoma } from "../data/colores-goma.js";
import { cargarCatalogo } from "../data/seed/cargar-catalogo.js";
import { confirmar } from "./dialogo.js";
import { MUSCULOS, MUSCULO_ETIQUETA } from "../domain/entities/musculos.js";
import { htmlNav, manejarNav } from "./nav.js";
/**
 * GESTOR DE EJERCICIOS (v2). Buscar/filtrar, editar (nombre, tipo, explicación,
 * claves, notas, zona, unilateral, imagen/vídeo) y crear/eliminar ejercicios.
 * Todo se guarda en el dispositivo (overrides + añadidos/borrados + medios en
 * IndexedDB), encima del catálogo base sin tocarlo.
 */
const TIPO_ETIQUETA = {
    fuerza: "Fuerza",
    cardio: "Cardio",
    movilidad: "Movilidad",
    calentamiento: "Calentamiento",
};
const TIPOS = ["fuerza", "cardio", "movilidad", "calentamiento"];
export function montarGestor(ctx, nav) {
    const { raiz } = ctx;
    const items = cargarCatalogo(); // en vivo: incluye tus ediciones y ejercicios propios
    let editandoId = null;
    let ztSel = "global";
    let tipoSel = "fuerza";
    let unilatSel = false;
    let matSel = new Set();
    let gomaSel = undefined;
    let musSel = new Set();
    let animado = false;
    // buscador + filtros de la lista
    let busca = "";
    const filtroTipos = new Set();
    const filtroZonas = new Set();
    const filtroMateriales = new Set();
    /** Filtros rápidos: solo los que no tienen vídeo / solo los ocultos. */
    let soloSinVideo = false;
    let soloOcultos = false;
    let ocultos = leerOcultos();
    /** ids sin vídeo (se rellena en segundo plano al abrir el Gestor). */
    const sinVideo = new Set();
    let videoComprobado = false;
    /** Cuenta que no es la dueña del catálogo común: solo puede ver y ocultar. */
    let soloLectura = ctx.app.sync.catalogoSoloLectura();
    /** Escritorio: hay cambios sin guardar en la ficha abierta a la derecha. */
    let sucio = false;
    raiz.classList.add("sin-nav", "gestor");
    /** Dónde se pinta la ficha: al lado de la lista (escritorio) o a pantalla completa. */
    function destinoFicha() {
        return (esEscritorio() ? raiz.querySelector("#g-ficha") : null) ?? raiz;
    }
    function filtrados() {
        const q = busca.trim().toLowerCase();
        return items.filter((e) => {
            if (q && !e.nombre.toLowerCase().includes(q))
                return false;
            if (filtroTipos.size > 0 && !filtroTipos.has(e.tipo))
                return false;
            if (filtroZonas.size > 0 && !filtroZonas.has(zonaTrabajoDe(e)))
                return false;
            if (filtroMateriales.size > 0 && !e.materiales.some((m) => filtroMateriales.has(m)))
                return false;
            if (soloSinVideo && !sinVideo.has(e.id))
                return false;
            if (soloOcultos && !ocultos.has(e.id))
                return false;
            return true;
        });
    }
    function refrescarLista() {
        const cont = raiz.querySelector("#g-lista");
        if (!cont)
            return;
        const lista = filtrados();
        if (lista.length === 0) {
            cont.innerHTML = `<p class="hint" style="margin-top:14px">Ningún ejercicio con esos criterios.</p>`;
            return;
        }
        let cuerpo = "";
        for (const g of TIPOS) {
            // Dentro de cada grupo, orden alfabético. Con locale español para que
            // acentos y eñes ordenen donde toca ("añadir" tras "anillo", no al final).
            const delGrupo = lista
                .filter((e) => e.tipo === g)
                .sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));
            if (delGrupo.length === 0)
                continue;
            cuerpo += `<p class="dayh">${TIPO_ETIQUETA[g]}</p>`;
            cuerpo += delGrupo
                .map((e) => `${soloSinVideo ? `<div class="pend-fila">` : ""}<button class="histrow${e.id === editandoId ? " sel" : ""}" data-editar="${e.id}">
            <div class="hr-main">
              <div class="hr-f">${esc(e.nombre)}${esAnadido(e.id) ? ' <span class="etq">propio</span>' : ""}${ocultos.has(e.id) ? ' <span class="etq">oculto</span>' : ""}</div>
              <div class="hr-s">${ZONA_TRABAJO_ETIQUETA[zonaTrabajoDe(e)]}${e.porLados ? " · dos lados" : ""}${e.materiales.length > 0 ? " · " + textoMaterial(e.materiales) : ""}${sinVideo.has(e.id) ? ' · <span class="fila-video">sin vídeo</span>' : ""}</div>
            </div>
            <span class="chev">›</span>
          </button>${soloSinVideo
                ? `<a class="pend-yt" href="https://www.youtube.com/results?search_query=${encodeURIComponent(e.nombre + " ejercicio")}" target="_blank" rel="noopener">Buscar en YouTube</a></div>`
                : ""}`)
                .join("");
        }
        cont.innerHTML = cuerpo;
    }
    function pintarLista() {
        const chipsTipo = TIPOS.map((t) => `<button class="chip ${filtroTipos.has(t) ? "on" : ""}" data-ftipo="${t}">${TIPO_ETIQUETA[t]}</button>`).join("");
        const chipsZona = ZONAS_TRABAJO.map((z) => `<button class="chip ${filtroZonas.has(z) ? "on" : ""}" data-fzona="${z}">${ZONA_TRABAJO_ETIQUETA[z]}</button>`).join("");
        const chipsMatFiltro = MATERIALES_UI.map((m) => `<button class="chip ${materialUIActivo(m, [...filtroMateriales]) ? "on" : ""}" data-fmat="${m.id}">${m.nombre}</button>`).join("");
        // Al repintar la lista en escritorio, la ficha abierta se conserva tal cual.
        const fichaAbierta = esEscritorio() && editandoId ? raiz.querySelector("#g-ficha") : null;
        const scrollPrevio = raiz.querySelector("#g-lista")?.scrollTop ?? 0;
        raiz.innerHTML = `
      <button class="back solo-movil" data-accion="volver">← Ajustes</button>
      <div class="grupo cab-pc g-cab">
      <h1 class="scr-title">Gestor de ejercicios</h1>
      ${soloLectura
            ? `<p class="hint" style="margin-top:0">El catálogo lo mantiene quien te pasó la app. Aquí puedes ver los ejercicios y ocultar los que no quieras que te salgan.</p>`
            : `<button class="btn primary wide" data-accion="nuevo">+ Nuevo ejercicio</button>`}
      <button class="btn wide solo-movil" data-accion="disenar" style="margin-top:8px">✎ Diseñar entrenamiento a medida</button>
      <details class="copias-plegable" style="margin-top:8px" ${soloLectura ? "hidden" : ""}>
        <summary>Copias de seguridad y traspaso</summary>
        <div class="copias-cuerpo">
        <div class="row" style="margin-top:8px">
          <button class="btn" style="flex:1" data-accion="exportar">Exportar datos</button>
          <label class="btn" style="flex:1;text-align:center;cursor:pointer">Importar datos<input id="g-importar" type="file" accept="application/json,.json" hidden /></label>
        </div>
        <p class="hint" style="margin-top:6px">Aunque la app sincroniza tu cuenta, esto sirve para: tener una copia en archivo, pasar tus datos a otra persona, o usar la app sin cuenta. Exporta aquí y en el otro dispositivo pulsa Importar.</p>
        </div>
      </details>
      </div>
      <div class="grupo g-filtros">
      <div class="chips g-rapidos" style="margin-top:12px">
        <button class="chip ${soloSinVideo ? "on" : ""}" data-accion="f-sinvideo">${videoComprobado ? `Sin vídeo (${sinVideo.size})` : "Sin vídeo (comprobando…)"}</button>
        <button class="chip ${soloOcultos ? "on" : ""}" data-accion="f-ocultos">Ocultos (${ocultos.size})</button>
      </div>
      ${soloLectura ? "" : leerTokenGithub()
            ? `<label class="subida-zona" id="g-zona-subida">
             <input id="g-subir-varios" type="file" accept="video/*" multiple hidden />
             <span class="subida-t">Arrastra aquí tus vídeos</span>
             <span class="hint" style="margin:0">o toca para elegirlos · la app los empareja con sus ejercicios y los sube a la web</span>
           </label>`
            : soloSinVideo ? `<p class="hint">Para subir vídeos desde aquí, añade tu llave de GitHub en Ajustes → Subida de vídeos.</p>` : ""}
      <input id="g-buscar" class="field" type="search" placeholder="Buscar por nombre…" value="${esc(busca)}" style="margin-top:12px" autocomplete="off" />
      <div class="grupo"><p class="lbl" style="margin-top:12px">Filtrar por tipo</p>
      <div class="chips" id="g-ftipo">${chipsTipo}</div></div>
      <div class="grupo"><p class="lbl" style="margin-top:10px">Filtrar por zona</p>
      <div class="chips" id="g-fzona">${chipsZona}</div></div>
      <div class="grupo"><p class="lbl" style="margin-top:10px">Filtrar por material</p>
      <div class="chips" id="g-fmat">${chipsMatFiltro}</div></div>
      </div>
      <div class="g-dos">
        <div id="g-lista" style="margin-top:12px"></div>
        <section id="g-ficha" class="solo-pc" aria-label="Ficha del ejercicio"><p class="g-vacio">Elige un ejercicio de la lista para ver su vídeo y editarlo.</p></section>
      </div>
      ${htmlNav("gestor")}
    `;
        if (fichaAbierta)
            raiz.querySelector("#g-ficha")?.replaceWith(fichaAbierta);
        refrescarLista();
        const contLista = raiz.querySelector("#g-lista");
        if (contLista)
            contLista.scrollTop = scrollPrevio;
        if (!animado) {
            animado = true;
            animarEntrada(raiz);
        }
    }
    async function pintarMediaPrev() {
        const cont = raiz.querySelector("#g-media-prev");
        if (!cont || !editandoId)
            return;
        const e = items.find((x) => x.id === editandoId);
        const propio = await urlMediaUsuario(editandoId);
        const q = raiz.querySelector("#g-quitar-media");
        if (propio) {
            cont.innerHTML =
                propio.tipo === "video"
                    ? `<video src="${propio.url}" autoplay loop muted playsinline></video>`
                    : `<img src="${propio.url}" alt="" />`;
            if (q)
                q.hidden = false;
            return;
        }
        // Prioridad: medio subido (este dispositivo) > URL de media (compartida) > imagen base.
        const url = e?.urlMedia?.trim();
        if (url) {
            const esVideo = /\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(url);
            cont.innerHTML = esVideo
                ? `<video src="${esc(url)}" autoplay loop muted playsinline></video>`
                : `<img src="${esc(url)}" alt="" />`;
            if (q)
                q.hidden = true;
            return;
        }
        const base = e?.images.find((m) => m.src || m.svg);
        if (base?.src)
            cont.innerHTML = `<img src="${esc(base.src)}" alt="" />`;
        else if (base?.svg)
            cont.innerHTML = base.svg;
        else
            cont.innerHTML = `<span class="prev-vacio">Sin imagen · sube una para este ejercicio</span>`;
        if (q)
            q.hidden = true;
    }
    /** ¿El ejercicio (según matSel en edición) usa gomas? */
    function usaGomas() {
        return matSel.has("banda") || matSel.has("goma_mangos");
    }
    /** Selector de color de goma. Solo se muestra si el ejercicio usa gomas. */
    function htmlSelectorGoma(_e) {
        if (!usaGomas())
            return "";
        const colores = leerColoresGoma();
        const chips = colores
            .map((c) => `<button class="goma-chip ${gomaSel === c.id ? "on" : ""}" data-goma="${esc(c.id)}">
          <span class="goma-muestra" style="background:${esc(c.css)}"></span>${esc(c.nombre)}
        </button>`)
            .join("");
        const ninguno = `<button class="goma-chip ${!gomaSel ? "on" : ""}" data-goma="">Sin preferencia</button>`;
        return `
      <p class="lbl" style="margin-top:14px">Color de goma que mejor va</p>
      <div class="chips" id="g-goma">${ninguno}${chips}</div>
      <p class="hint" style="margin-top:6px">Se mostrará en la pantalla de sesión. Edita los colores disponibles desde Ajustes.</p>`;
    }
    /** Ficha de solo lectura: vídeo, explicación y el interruptor de ocultar. */
    function pintarLectura(e) {
        const claves = (e.claves ?? []).map((c) => `<li>${esc(c)}</li>`).join("");
        destinoFicha().innerHTML = `
      <button class="back solo-movil" data-accion="volver-lista">← Todos los ejercicios</button>
      <h1 class="scr-title">${esc(e.nombre)}</h1>
      <div id="g-media-prev" class="mediabox"></div>
      <p class="hint">${esc(ZONA_TRABAJO_ETIQUETA[zonaTrabajoDe(e)])}${e.porLados ? " · dos lados" : ""}${e.materiales.length ? " · " + esc(textoMaterial(e.materiales)) : ""}</p>
      <div class="frow" style="margin-top:14px">
        <div><div class="nm">Ocultar</div><div class="hint">no saldrá al generar tus entrenamientos (no se borra)</div></div>
        <button class="tgl ${ocultos.has(e.id) ? "on" : ""}" data-accion="toggle-oculto" aria-pressed="${ocultos.has(e.id)}"><i></i></button>
      </div>
      ${e.consejo ? `<p class="lbl" style="margin-top:14px">Indicaciones</p><p>${esc(e.consejo)}</p>` : ""}
      ${claves ? `<p class="lbl" style="margin-top:14px">Claves</p><ul class="klist">${claves}</ul>` : ""}
    `;
        void pintarMediaPrev();
    }
    function pintarEdicion(e) {
        if (soloLectura)
            return pintarLectura(e);
        ztSel = zonaTrabajoDe(e);
        tipoSel = e.tipo;
        unilatSel = !!e.porLados;
        matSel = new Set(e.materiales ?? []);
        gomaSel = e.gomaColorId;
        musSel = new Set(e.musculos ?? []);
        const segTipo = TIPOS.map((t) => `<button data-tipo="${t}" class="chip ${t === tipoSel ? "on" : ""}">${TIPO_ETIQUETA[t]}</button>`).join("");
        const segZT = ZONAS_TRABAJO.map((z) => `<button data-zt="${z}" class="chip ${z === ztSel ? "on" : ""}">${ZONA_TRABAJO_ETIQUETA[z]}</button>`).join("");
        const segMat = MATERIALES_UI.map((m) => `<button data-mat="${m.id}" class="chip ${materialUIActivo(m, [...matSel]) ? "on" : ""}">${m.nombre}</button>`).join("");
        sucio = false;
        const ficha = destinoFicha();
        ficha.innerHTML = `
      <button class="back solo-movil" data-accion="volver-lista">← Todos los ejercicios</button>
      <h1 class="scr-title">${esc(e.nombre)}</h1>

      <div class="grupo g-ed">
      <div class="grupo g-ed-a">
      <p class="lbl">Imagen / vídeo de ayuda</p>
      <div id="g-media-prev" class="mediabox"></div>
      <div class="row" style="margin-top:8px">
        <label class="btn" style="flex:1;text-align:center;cursor:pointer">Subir imagen<input id="g-file-img" type="file" accept="image/*" hidden /></label>
        <label class="btn" style="flex:1;text-align:center;cursor:pointer">Subir vídeo<input id="g-file-vid" type="file" accept="video/*" hidden /></label>
      </div>
      <button id="g-quitar-media" class="btn wide" data-accion="quitar-media" style="margin-top:8px" hidden>Quitar medio propio</button>

      <p class="lbl" style="margin-top:16px">Nombre</p>
      <input id="g-nombre" class="field" type="text" value="${esc(e.nombre)}" autocomplete="off" />

      </div>
      <div class="grupo g-ed-b">
      <p class="lbl" style="margin-top:14px">Tipo</p>
      <div class="chips" id="g-tipo">${segTipo}</div>

      <p class="lbl" style="margin-top:14px">Zona de trabajo</p>
      <div class="chips" id="g-zt">${segZT}</div>

      <p class="lbl" style="margin-top:14px">Músculos que trabaja</p>
      <div class="chips" id="g-mus">${MUSCULOS.map((m) => `<button data-mus="${m}" class="chip ${musSel.has(m) ? "on" : ""}">${MUSCULO_ETIQUETA[m]}</button>`).join("")}</div>
      <p class="hint" style="margin-top:6px">Se usa para montar series con lógica (que no caigan dos ejercicios del mismo grupo seguidos). Los de movilidad pueden ir sin marcar.</p>

      <p class="lbl" style="margin-top:14px">Material necesario</p>
      <div class="chips" id="g-mat">${segMat}</div>
      <p class="hint" style="margin-top:6px">Marca lo que hace falta para este ejercicio. Al montar un entrenamiento con material disponible, se filtran los que requieran algo que no tengas.</p>

      <div id="g-goma-wrap">${htmlSelectorGoma(e)}</div>

      <div class="frow" style="margin-top:14px">
        <div><div class="nm">Ocultar</div><div class="hint">no saldrá al generar tus entrenamientos (no se borra)</div></div>
        <button class="tgl ${ocultos.has(e.id) ? "on" : ""}" data-accion="toggle-oculto" aria-pressed="${ocultos.has(e.id)}"><i></i></button>
      </div>

      <div class="frow" style="margin-top:14px">
        <div><div class="nm">Unilateral</div><div class="hint">se hace a los dos lados seguidos (saldrá dos veces)</div></div>
        <button class="tgl ${unilatSel ? "on" : ""}" data-accion="toggle-unilat" aria-pressed="${unilatSel}"><i></i></button>
      </div>

      </div>
      <div class="grupo g-ed-c">
      <p class="lbl" style="margin-top:14px">Indicaciones / explicación</p>
      <textarea id="g-consejo" class="field" rows="2">${esc(e.consejo)}</textarea>

      <p class="lbl" style="margin-top:14px">Claves · una por línea</p>
      <textarea id="g-claves" class="field" rows="4" placeholder="Un punto de técnica por línea…">${esc((e.claves ?? []).join("\n"))}</textarea>

      <p class="lbl" style="margin-top:14px">Notas</p>
      <textarea id="g-notas" class="field" rows="2" placeholder="Tus notas personales…">${esc(e.notas ?? "")}</textarea>

      <p class="lbl" style="margin-top:14px">URL de vídeo/imagen (se comparte a todos)</p>
      <input id="g-urlmedia" class="field" type="text" value="${esc(e.urlMedia ?? "")}" placeholder="media/mi-video.mp4" autocomplete="off" />
      <p class="hint" style="margin-top:6px">Apunta a un archivo de la carpeta media/ de la web. Al ser texto, se sincroniza a todos los dispositivos (los vídeos subidos, en cambio, se quedan en este). Si ambos existen, manda el subido.</p>
      </div>
      </div>

      <div class="grupo g-pie">
      <button class="btn primary wide" data-accion="guardar" style="margin-top:18px">Guardar</button>
      <button class="btn wide" data-accion="eliminar" style="margin-top:10px;color:var(--danger-ink);border-color:var(--danger-soft)">Eliminar ejercicio</button>
      </div>
    `;
        if (ficha === raiz)
            animarEntrada(raiz);
        void pintarMediaPrev();
    }
    // Posición del scroll en la lista, para devolver al usuario a su sitio al
    // volver del detalle. Y `modoAnterior` distingue ENTRAR en el detalle de un
    // simple repintado (al marcar un chip, por ejemplo): solo al entrar hay que
    // subir arriba del todo; si subiéramos en cada repintado, sería insufrible.
    let scrollLista = 0;
    let modoAnterior = null;
    function render() {
        if (esEscritorio()) {
            if (!raiz.querySelector("#g-ficha"))
                pintarLista();
            else
                refrescarLista();
            const e = items.find((x) => x.id === editandoId);
            if (e) {
                pintarEdicion(e);
                raiz.querySelector("#g-ficha")?.scrollTo(0, 0);
            }
            else {
                editandoId = null;
                sucio = false;
                const ficha = raiz.querySelector("#g-ficha");
                if (ficha)
                    ficha.innerHTML = `<p class="g-vacio">Elige un ejercicio de la lista para ver su vídeo y editarlo.</p>`;
            }
            modoAnterior = null;
            return;
        }
        const modo = editandoId ? "edicion" : "lista";
        const entrandoEnDetalle = modo === "edicion" && modoAnterior !== "edicion";
        const volviendoALista = modo === "lista" && modoAnterior === "edicion";
        if (entrandoEnDetalle)
            scrollLista = window.scrollY;
        if (editandoId) {
            const e = items.find((x) => x.id === editandoId);
            if (e)
                pintarEdicion(e);
            else {
                editandoId = null;
                pintarLista();
            }
        }
        else {
            pintarLista();
        }
        // El detalle SIEMPRE se abre por arriba: lo primero es el vídeo.
        if (entrandoEnDetalle)
            window.scrollTo(0, 0);
        // Y al volver, se recupera el punto de la lista donde estabas.
        else if (volviendoALista)
            window.scrollTo(0, scrollLista);
        modoAnterior = modo;
    }
    function guardar() {
        const e = items.find((x) => x.id === editandoId);
        if (!e)
            return;
        const nombre = (raiz.querySelector("#g-nombre")?.value ?? "").trim();
        const consejo = (raiz.querySelector("#g-consejo")?.value ?? "").trim();
        const notas = (raiz.querySelector("#g-notas")?.value ?? "").trim();
        const urlMedia = (raiz.querySelector("#g-urlmedia")?.value ?? "").trim();
        const clavesTxt = raiz.querySelector("#g-claves")?.value ?? "";
        const claves = clavesTxt.split("\n").map((l) => l.trim()).filter((l) => l.length > 0);
        e.nombre = nombre || e.nombre;
        e.tipo = tipoSel;
        e.consejo = consejo;
        e.notas = notas || undefined;
        e.claves = claves;
        e.zonaTrabajo = ztSel;
        e.porLados = unilatSel;
        e.urlMedia = urlMedia || undefined;
        e.materiales = [...matSel];
        e.gomaColorId = usaGomas() ? gomaSel : undefined;
        e.musculos = [...musSel];
        if (esAnadido(e.id)) {
            // ejercicio propio: se actualiza entero (y recalculamos su patrón)
            e.patron = patronDesde(tipoSel, ztSel);
            if (e.variantes[0])
                e.variantes[0].cue = consejo;
            actualizarAnadido(e);
        }
        else {
            guardarOverride(e.id, {
                nombre: nombre || undefined,
                tipo: tipoSel,
                consejo,
                notas,
                claves,
                zonaTrabajo: ztSel,
                porLados: unilatSel,
                urlMedia: urlMedia || undefined,
                materiales: [...matSel],
                gomaColorId: usaGomas() ? gomaSel : undefined,
                musculos: [...musSel],
            });
        }
        aviso("Guardado");
        // Si le has puesto vídeo, deja de contar como "sin vídeo".
        void tieneVideo(e).then((si) => { if (si)
            sinVideo.delete(e.id);
        else
            sinVideo.add(e.id); });
        sucio = false;
        if (esEscritorio()) {
            // La ficha sigue abierta: solo cambian la lista y el título.
            refrescarLista();
            const titulo = raiz.querySelector("#g-ficha .scr-title");
            if (titulo)
                titulo.textContent = e.nombre;
            return;
        }
        editandoId = null;
        render();
    }
    /** Antes de dejar la ficha (escritorio), avisa si hay cambios sin guardar. */
    function dejarFicha(seguir) {
        if (!sucio || !esEscritorio()) {
            seguir();
            return;
        }
        void confirmar({
            titulo: "¿Descartar los cambios?",
            texto: "Has cambiado cosas en este ejercicio y no están guardadas.",
            aceptar: "Descartar",
            cancelar: "Seguir editando",
            peligro: true,
        }).then((ok) => {
            if (!ok)
                return;
            sucio = false;
            seguir();
        });
    }
    function eliminar() {
        const e = items.find((x) => x.id === editandoId);
        if (!e)
            return;
        void confirmar({
            titulo: "¿Borrar este ejercicio?",
            texto: `"${e.nombre}" se quitará de tu catálogo, junto con el vídeo que tenga subido. No se puede deshacer.`,
            aceptar: "Borrar",
            cancelar: "Conservar",
            peligro: true,
        }).then((ok) => {
            if (ok)
                eliminarConfirmado(e);
        });
    }
    function eliminarConfirmado(e) {
        eliminarEjercicio(e.id);
        void borrarMediaUsuario(e.id);
        const i = items.indexOf(e);
        if (i >= 0)
            items.splice(i, 1);
        aviso("Ejercicio eliminado");
        editandoId = null;
        render();
    }
    function nuevo() {
        const ej = crearEjercicioUsuario({ nombre: "Nuevo ejercicio", tipo: "fuerza", zonaTrabajo: "global" });
        items.push(ej);
        editandoId = ej.id;
        render();
    }
    function descargar(nombre, texto) {
        const b = new Blob([texto], { type: "application/json" });
        const u = URL.createObjectURL(b);
        const a = document.createElement("a");
        a.href = u;
        a.download = nombre;
        a.click();
        setTimeout(() => URL.revokeObjectURL(u), 1000);
    }
    async function exportar() {
        aviso("Preparando…");
        const datos = { version: 1, textos: exportarTextos(), medios: await exportarMedios() };
        descargar("base-datos.json", JSON.stringify(datos));
        aviso("Datos exportados");
    }
    async function importar(archivo) {
        try {
            const txt = await archivo.text();
            const d = JSON.parse(txt);
            if (d.textos)
                importarTextos(d.textos);
            if (d.medios)
                await importarMedios(d.medios);
            aviso("Importado. Recargando…");
            setTimeout(() => location.reload(), 800);
        }
        catch {
            aviso("Archivo no válido");
        }
    }
    async function alCambiar(ev) {
        const t = ev.target;
        if (t.id === "g-buscar") {
            // Al salir del buscador (tocar un ejercicio) llega un "change" con el
            // mismo texto: repintar ahí se comía el toque. Solo si cambió algo.
            if (t.value === busca)
                return;
            busca = t.value;
            refrescarLista();
            return;
        }
        if (t.id === "g-importar" && t.files && t.files[0]) {
            await importar(t.files[0]);
            t.value = "";
            return;
        }
        if (t.id === "g-subir-varios" && t.files && t.files.length > 0) {
            emparejarYSubir([...t.files]);
            t.value = "";
            return;
        }
        if (["g-nombre", "g-consejo", "g-claves", "g-notas", "g-urlmedia"].includes(t.id)) {
            sucio = true;
            return;
        }
        if (!editandoId || !t.files || t.files.length === 0)
            return;
        const archivo = t.files[0];
        if (t.id === "g-file-img") {
            await guardarMediaUsuario(editandoId, "imagen", archivo);
            await pintarMediaPrev();
            aviso("Imagen guardada");
        }
        else if (t.id === "g-file-vid") {
            if (leerTokenGithub() && !soloLectura) {
                // Con llave: el vídeo va a la web, para todos.
                try {
                    aviso("Subiendo vídeo…");
                    const ruta = await subirVideoGithub(nombreArchivoPara(editandoId, archivo), archivo);
                    guardarOverride(editandoId, { urlMedia: ruta });
                    const campo = raiz.querySelector("#g-urlmedia");
                    if (campo)
                        campo.value = ruta;
                    sinVideo.delete(editandoId);
                    void ctx.app.sync.sincronizar();
                    aviso("Vídeo subido. En 1-2 minutos estará en todos los móviles.");
                    // Mientras GitHub lo publica, se ve la copia local.
                    await guardarMediaUsuario(editandoId, "video", archivo);
                    await pintarMediaPrev();
                }
                catch (err) {
                    aviso(err.message);
                }
            }
            else {
                await guardarMediaUsuario(editandoId, "video", archivo);
                await pintarMediaPrev();
                aviso("Vídeo guardado en este dispositivo");
            }
        }
        t.value = "";
    }
    /**
     * SUBIDA EN LOTE: empareja cada archivo con el ejercicio de nombre más
     * parecido (los que no tienen vídeo, primero), deja corregirlo y sube.
     */
    function emparejarYSubir(archivos) {
        const videos = archivos.filter((f) => /^video\//.test(f.type) || /\.(mp4|webm|m4v|mov)$/i.test(f.name));
        if (videos.length === 0) {
            aviso("Eso no parecen vídeos.");
            return;
        }
        const todos = [...items].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
        const propuesta = videos.map((f) => {
            let mejor = null;
            let nota = 0;
            for (const e of items) {
                const p = parecido(f.name, e.nombre) + (sinVideo.has(e.id) ? 0.05 : 0);
                if (p > nota) {
                    nota = p;
                    mejor = e;
                }
            }
            return { f, id: nota >= 0.5 && mejor ? mejor.id : "" };
        });
        const velo = document.createElement("div");
        velo.className = "velo";
        const opciones = (sel) => `<option value="">— Elige ejercicio —</option>` +
            todos.map((e) => `<option value="${esc(e.id)}" ${e.id === sel ? "selected" : ""}>${esc(e.nombre)}${sinVideo.has(e.id) ? " · sin vídeo" : ""}</option>`).join("");
        velo.innerHTML = `
      <div class="panel" role="dialog" aria-label="Subir vídeos">
        <div class="panel-hd"><h2>Subir ${videos.length} ${videos.length === 1 ? "vídeo" : "vídeos"}</h2><button class="panel-x" data-x aria-label="Cerrar">✕</button></div>
        <p class="sub">Revisa a qué ejercicio va cada uno.</p>
        <div class="subida-lista">
          ${propuesta.map((p, i) => `
            <div class="subida-fila">
              <div class="subida-arch">${esc(p.f.name)} <span class="hint" style="margin:0">· ${(p.f.size / 1048576).toFixed(1)} MB</span></div>
              <select class="field" data-i="${i}">${opciones(p.id)}</select>
              <div class="subida-estado" data-estado="${i}"></div>
            </div>`).join("")}
        </div>
        <div class="row" style="margin-top:14px">
          <button class="btn" data-x>Cancelar</button>
          <button class="btn primary" data-subir>Subir</button>
        </div>
      </div>`;
        document.body.appendChild(velo);
        velo.addEventListener("change", (ev) => {
            const sel = ev.target;
            const i = Number(sel.dataset["i"]);
            if (propuesta[i])
                propuesta[i].id = sel.value;
        });
        velo.addEventListener("click", async (ev) => {
            const el = ev.target;
            if (el === velo || el.closest("[data-x]")) {
                velo.remove();
                return;
            }
            if (!el.closest("[data-subir]"))
                return;
            const boton = el.closest("[data-subir]");
            const pendientes = propuesta.filter((p) => p.id);
            if (pendientes.length === 0) {
                aviso("Elige el ejercicio de cada vídeo.");
                return;
            }
            boton.disabled = true;
            let hechos = 0;
            for (let i = 0; i < propuesta.length; i++) {
                const p = propuesta[i];
                const estado = velo.querySelector(`[data-estado="${i}"]`);
                if (!p.id) {
                    if (estado)
                        estado.textContent = "Sin ejercicio: no se sube.";
                    continue;
                }
                if (estado)
                    estado.textContent = "Subiendo…";
                try {
                    const ruta = await subirVideoGithub(nombreArchivoPara(p.id, p.f), p.f);
                    guardarOverride(p.id, { urlMedia: ruta });
                    await guardarMediaUsuario(p.id, "video", p.f); // se ve ya, mientras GitHub lo publica
                    sinVideo.delete(p.id);
                    hechos++;
                    if (estado)
                        estado.textContent = "✓ Subido";
                }
                catch (err) {
                    if (estado)
                        estado.textContent = err.message;
                }
            }
            if (hechos > 0)
                void ctx.app.sync.sincronizar();
            boton.disabled = false;
            boton.textContent = "Hecho";
            boton.removeAttribute("data-subir");
            boton.setAttribute("data-x", "");
            aviso(`${hechos} ${hechos === 1 ? "vídeo subido" : "vídeos subidos"}. En 1-2 minutos estarán en todos los móviles.`);
            pintarLista();
        });
    }
    function alPulsar(ev) {
        const boton = ev.target.closest("button");
        if (!boton)
            return;
        const d = boton.dataset;
        if (d["nav"]) {
            if (d["nav"] !== "gestor")
                dejarFicha(() => manejarNav(boton, nav, "gestor"));
            return;
        }
        if (d["accion"] === "volver")
            return nav.aAjustes();
        if (d["tipo"] || d["zt"] || d["mat"] || d["mus"] || d["goma"] !== undefined || d["accion"] === "toggle-unilat")
            sucio = true;
        if (d["accion"] === "volver-lista") {
            editandoId = null;
            return render();
        }
        if (d["accion"] === "nuevo")
            return dejarFicha(nuevo);
        if (d["accion"] === "disenar")
            return nav.aDisenador();
        if (d["accion"] === "exportar") {
            void exportar();
            return;
        }
        if (d["editar"]) {
            const id = d["editar"];
            if (esEscritorio() && id === editandoId)
                return;
            return dejarFicha(() => {
                editandoId = id;
                render();
            });
        }
        if (d["ftipo"]) {
            const t = d["ftipo"];
            if (filtroTipos.has(t))
                filtroTipos.delete(t);
            else
                filtroTipos.add(t);
            boton.classList.toggle("on");
            return refrescarLista();
        }
        if (d["fzona"]) {
            const z = d["fzona"];
            if (filtroZonas.has(z))
                filtroZonas.delete(z);
            else
                filtroZonas.add(z);
            boton.classList.toggle("on");
            return refrescarLista();
        }
        if (d["fmat"]) {
            const mu = MATERIALES_UI.find((x) => x.id === d["fmat"]);
            if (!mu)
                return;
            const nuevo = alternarMaterialUI(mu, [...filtroMateriales]);
            filtroMateriales.clear();
            nuevo.forEach((m) => filtroMateriales.add(m));
            boton.classList.toggle("on", materialUIActivo(mu, nuevo));
            return refrescarLista();
        }
        if (d["tipo"]) {
            tipoSel = d["tipo"];
            raiz.querySelectorAll("#g-tipo [data-tipo]").forEach((b) => b.classList.toggle("on", b === boton));
            return;
        }
        if (d["zt"]) {
            ztSel = d["zt"];
            raiz.querySelectorAll("#g-zt [data-zt]").forEach((b) => b.classList.toggle("on", b === boton));
            return;
        }
        if (d["mat"]) {
            const mu = MATERIALES_UI.find((x) => x.id === d["mat"]);
            if (!mu)
                return;
            matSel = new Set(alternarMaterialUI(mu, [...matSel]));
            boton.classList.toggle("on", materialUIActivo(mu, [...matSel]));
            // El selector de goma aparece/desaparece según si ahora usa gomas.
            const wrap = raiz.querySelector("#g-goma-wrap");
            const e = items.find((x) => x.id === editandoId);
            if (wrap && e)
                wrap.innerHTML = htmlSelectorGoma(e);
            return;
        }
        if (d["mus"]) {
            const m = d["mus"];
            if (musSel.has(m))
                musSel.delete(m);
            else
                musSel.add(m);
            boton.classList.toggle("on", musSel.has(m));
            return;
        }
        if (d["goma"] !== undefined) {
            gomaSel = d["goma"] || undefined;
            raiz.querySelectorAll("#g-goma [data-goma]").forEach((b) => b.classList.toggle("on", b === boton));
            return;
        }
        if (d["accion"] === "f-sinvideo") {
            soloSinVideo = !soloSinVideo;
            if (soloSinVideo)
                soloOcultos = false;
            return pintarLista();
        }
        if (d["accion"] === "f-ocultos") {
            soloOcultos = !soloOcultos;
            if (soloOcultos)
                soloSinVideo = false;
            return pintarLista();
        }
        if (d["accion"] === "toggle-oculto" && editandoId) {
            const id = editandoId;
            const nuevo = new Set(ocultos);
            if (nuevo.has(id))
                nuevo.delete(id);
            else
                nuevo.add(id);
            ocultos = nuevo;
            fijarOcultos(nuevo);
            boton.classList.toggle("on", nuevo.has(id));
            boton.setAttribute("aria-pressed", String(nuevo.has(id)));
            void guardarOcultosEnPerfil([...nuevo]);
            return;
        }
        if (d["accion"] === "toggle-unilat") {
            unilatSel = !unilatSel;
            boton.classList.toggle("on", unilatSel);
            boton.setAttribute("aria-pressed", String(unilatSel));
            return;
        }
        if (d["accion"] === "quitar-media") {
            if (editandoId) {
                const id = editandoId;
                void confirmar({
                    titulo: "¿Quitar el vídeo?",
                    texto: "Se borrará de este dispositivo. Si lo tienes enlazado por URL, esa seguirá funcionando.",
                    aceptar: "Quitar",
                    cancelar: "Conservar",
                    peligro: true,
                }).then((ok) => {
                    if (!ok)
                        return;
                    void borrarMediaUsuario(id).then(() => pintarMediaPrev());
                    aviso("Vídeo quitado");
                });
            }
            return;
        }
        if (d["accion"] === "guardar")
            return guardar();
        if (d["accion"] === "eliminar")
            return eliminar();
    }
    /** Los ocultos son personales: van al perfil (y de ahí a tu cuenta). */
    async function guardarOcultosEnPerfil(ids) {
        try {
            const u = await ctx.app.repos.usuarios.obtenerActivo();
            await ctx.app.repos.usuarios.guardar({ ...u, ocultos: ids });
            void ctx.app.sync.sincronizar();
        }
        catch {
            aviso("No se pudo guardar.");
        }
    }
    /** Comprueba en segundo plano qué ejercicios no tienen vídeo. */
    async function comprobarVideos() {
        const resultados = await Promise.all(items.map(async (e) => [e.id, await tieneVideo(e)]));
        for (const [id, si] of resultados)
            if (!si)
                sinVideo.add(id);
        videoComprobado = true;
        if (!editandoId || esEscritorio())
            pintarLista();
    }
    raiz.addEventListener("click", alPulsar);
    const alCambio = (ev) => void alCambiar(ev);
    raiz.addEventListener("change", alCambio);
    // Arrastrar vídeos desde el Finder a la lista del Gestor.
    function alArrastrar(ev) {
        if (editandoId || soloLectura || !leerTokenGithub())
            return;
        if (!ev.dataTransfer?.types.includes("Files"))
            return;
        ev.preventDefault();
        raiz.querySelector("#g-zona-subida")?.classList.add("encima");
    }
    function alSoltar(ev) {
        if (editandoId || soloLectura || !leerTokenGithub())
            return;
        raiz.querySelector("#g-zona-subida")?.classList.remove("encima");
        const archivos = ev.dataTransfer?.files;
        if (!archivos || archivos.length === 0)
            return;
        ev.preventDefault();
        emparejarYSubir([...archivos]);
    }
    raiz.addEventListener("dragover", alArrastrar);
    raiz.addEventListener("drop", alSoltar);
    raiz.addEventListener("input", alCambio);
    // Al pasar de ventana ancha a estrecha (o al revés) cambia el reparto.
    const alCambiarAncho = () => {
        raiz.innerHTML = "";
        render();
    };
    mqEscritorio.addEventListener("change", alCambiarAncho);
    render();
    void comprobarVideos();
    // Si hay cuenta, se confirma si es la dueña del catálogo (puede tardar un
    // momento la primera vez) y se repinta si cambia el modo.
    if (ctx.app.sync.obtenerUsuario()) {
        void ctx.app.sync.comprobarDueno().then(() => {
            const ahora = ctx.app.sync.catalogoSoloLectura();
            if (ahora !== soloLectura) {
                soloLectura = ahora;
                if (esEscritorio())
                    pintarLista();
                render();
            }
        });
    }
    return () => {
        raiz.removeEventListener("dragover", alArrastrar);
        raiz.removeEventListener("drop", alSoltar);
        raiz.removeEventListener("click", alPulsar);
        raiz.removeEventListener("change", alCambio);
        raiz.removeEventListener("input", alCambio);
        mqEscritorio.removeEventListener("change", alCambiarAncho);
        raiz.classList.remove("sin-nav", "gestor");
    };
}
