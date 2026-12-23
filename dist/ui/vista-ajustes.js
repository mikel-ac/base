import { TODAS_ZONAS } from "../domain/entities/tipos.js";
import { clamp } from "../core/util.js";
import { animarEntrada, aviso, esc } from "./comunes.js";
import { fijarTema, temaActual } from "./tema.js";
import { iniciarSesionGoogle, cerrarSesion } from "../data/firebase/firebase-auth.js";
import { mostrarEditorGomas } from "./editor-gomas.js";
import { cargarCatalogo } from "../data/seed/cargar-catalogo.js";
import { guardarOverride, actualizarAnadido, esAnadido } from "../data/overrides.js";
import { inferirMusculos } from "../domain/usecases/inferir-musculos.js";
import { confirmarResumen, confirmar } from "./dialogo.js";
import { htmlNav, manejarNav } from "./nav.js";
import { VERSION_APP } from "./version.js";
import { leerTokenGithub, guardarTokenGithub, probarTokenGithub } from "../data/github-media.js";
import { habitualDe } from "../domain/entities/usuario.js";
import { ENFOQUES_DIA } from "../domain/usecases/generar-circuito.js";
import { reiniciarHoy } from "./vista-inicio.js";
/** Límites y pasos de cada valor del entrenamiento habitual. */
const LIM_HABITUAL = {
    series: { min: 1, max: 8, paso: 1 },
    minutosPorSerie: { min: 4, max: 30, paso: 1 },
    calentamientoMin: { min: 0, max: 10, paso: 1 },
    workSec: { min: 15, max: 120, paso: 5 },
    restSec: { min: 0, max: 90, paso: 5 },
    descansoSerieSec: { min: 0, max: 180, paso: 15 },
    repeticiones: { min: 2, max: 50, paso: 1 },
};
/**
 * PANTALLA DE AJUSTES / PERFIL (guía §7): nombre, objetivo semanal,
 * molestias permanentes y Apariencia (Sistema / Claro / Oscuro).
 * Los cambios se guardan al momento, sin botón de guardar: es un perfil
 * local, no un formulario. El tema se persiste en el dispositivo y la
 * elección manual manda sobre el modo del sistema.
 */
const ETIQUETA_ZONA = {
    hombro: "Hombro",
    muneca: "Muñeca",
    codo: "Codo",
    rodilla: "Rodilla",
    tobillo: "Tobillo",
    gemelo: "Gemelo",
    lumbar: "Lumbar",
    cuello: "Cuello",
};
export function montarAjustes(ctx, nav) {
    const { raiz, app } = ctx;
    let usuario = null;
    let animado = false;
    // Estado del bloque "Cuenta y sincronización".
    let user = app.sync.obtenerUsuario();
    let estadoSync = app.sync.obtenerEstado();
    const desuscribirSync = app.sync.suscribirEstado((e) => {
        estadoSync = e;
        user = app.sync.obtenerUsuario();
        actualizarBloqueCuenta();
    });
    // ---------- Bloque "Cuenta y sincronización" ----------
    const ESTADO_TEXTO = {
        desconectado: "",
        sincronizando: "Sincronizando…",
        sincronizado: "Sincronizado",
        sin_conexion: "Sin conexión · se sincroniza al volver",
        error: "No se pudo sincronizar ahora",
    };
    function hace(ts) {
        if (!ts)
            return "";
        const s = Math.round((Date.now() - ts) / 1000);
        if (s < 60)
            return " · hace un momento";
        const m = Math.round(s / 60);
        if (m < 60)
            return ` · hace ${m} min`;
        const h = Math.round(m / 60);
        return ` · hace ${h} h`;
    }
    function htmlBloqueCuenta() {
        if (!user) {
            return `
        <p class="hint" style="margin-top:0">Entra para tener tu historial, ajustes y entrenamientos en todos tus dispositivos.</p>
        <button class="btn wide g-signin" data-accion="login">
          <span class="g-logo" aria-hidden="true">G</span> Continuar con Google
        </button>
        <p class="hint">Sin cuenta la app funciona igual, solo en este dispositivo.</p>`;
        }
        const nombre = esc(user.displayName ?? "Tu cuenta");
        const email = esc(user.email ?? "");
        const inicial = (user.displayName ?? user.email ?? "?").charAt(0).toUpperCase();
        const estadoTxt = ESTADO_TEXTO[estadoSync] || "Conectado";
        const cuando = estadoSync === "sincronizado" ? hace(app.sync.obtenerUltimaSync()) : "";
        const uidCorto = user.uid.length > 12 ? `${user.uid.slice(0, 6)}…${user.uid.slice(-4)}` : user.uid;
        const claseEstado = estadoSync === "sincronizado" ? "ok" : estadoSync === "error" ? "err" : "neutro";
        return `
      <div class="cuenta-fila">
        <div class="avatar">${esc(inicial)}</div>
        <div style="min-width:0">
          <div class="nm">${nombre}</div>
          <div class="hint" style="margin:0">${email}</div>
        </div>
      </div>
      <div class="sync-estado ${claseEstado}">${esc(estadoTxt + cuando)}
        <button class="link" data-accion="sync-ahora" style="margin-left:auto;padding:0 4px">Sincronizar</button>
      </div>
      <details class="tecnico">
      <summary class="hint">Detalles técnicos</summary>
      <div class="uid-fila">
        <span class="hint" style="margin:0">UID</span>
        <code class="uid">${esc(uidCorto)}</code>
        <button class="link" data-accion="copiar-uid" style="margin-left:auto;padding:0 4px">Copiar</button>
      </div>
      <p class="hint">El UID solo hace falta para administrar el catálogo común.</p>
      <div class="uid-fila">
        <span class="hint" style="margin:0">Catálogo común</span>
        <span class="hint" style="margin:0 0 0 8px;font-weight:700">${app.sync.esDuenoCatalogo() === true ? "lo editas tú" : app.sync.esDuenoCatalogo() === false ? "solo lectura" : "sin comprobar"}</span>
        <button class="link" data-accion="recomprobar-dueno" style="margin-left:auto;padding:0 4px">Comprobar</button>
      </div>
      </details>
      <button class="btn wide" data-accion="logout" style="color:var(--danger-ink);border-color:var(--danger-soft);margin-top:6px">Cerrar sesión</button>`;
    }
    /** Texto corto para el summary plegado (a la derecha del título). */
    function miniEstadoCuenta() {
        if (!user)
            return "Entrar";
        if (estadoSync === "sincronizado")
            return "Sincronizado";
        if (estadoSync === "sincronizando")
            return "Sincronizando…";
        if (estadoSync === "sin_conexion")
            return "Sin conexión";
        if (estadoSync === "error")
            return "Error";
        return esc(user.displayName ?? "Conectado");
    }
    function actualizarBloqueCuenta() {
        const cont = raiz.querySelector("#bloque-cuenta-inner");
        if (cont)
            cont.innerHTML = htmlBloqueCuenta();
        const mini = raiz.querySelector("#cuenta-mini");
        if (mini)
            mini.textContent = miniEstadoCuenta();
    }
    async function guardar(cambios) {
        if (!usuario)
            return;
        usuario = { ...usuario, ...cambios };
        try {
            await app.repos.usuarios.guardar(usuario);
        }
        catch {
            aviso("No se pudo guardar el cambio.");
        }
        pintar();
    }
    function pintar() {
        if (!usuario)
            return;
        const u = usuario;
        const tema = temaActual();
        const chipsMolestias = TODAS_ZONAS.map((z) => `<button class="chip ${u.molestiasPermanentes.includes(z) ? "on" : ""}" data-zona="${z}">${ETIQUETA_ZONA[z]}</button>`).join("");
        const segTema = ["sistema", "claro", "oscuro"]
            .map((t) => `<button data-tema="${t}" class="${tema === t ? "on" : ""}">${t.charAt(0).toUpperCase() + t.slice(1)}</button>`)
            .join("");
        raiz.innerHTML = `
      <h1 class="scr-title">Ajustes</h1>
      <div class="grupo aj-cols">
      <div class="grupo">

      <div>
        <p class="lbl">Perfil</p>
        <label class="campo">
          <input id="nombre" class="field" type="text" value="${esc(u.nombre === "Yo" ? "" : u.nombre)}" placeholder="Tu nombre" autocomplete="off" />
        </label>
        <div class="frow">
          <div>
            <div class="nm">Objetivo semanal</div>
            <div class="hint">sesiones por semana, como guía amable</div>
          </div>
          <div class="stp">
            <button data-objetivo="-1" aria-label="Menos sesiones">−</button>
            <span class="v">${u.objetivoSemanal}</span>
            <button data-objetivo="+1" aria-label="Más sesiones">+</button>
          </div>
        </div>
      </div>

      ${htmlHabitual(habitualDe(u))}
      </div>
      <div class="grupo">


      <div>
        <p class="lbl">Molestias permanentes</p>
        <div class="chips">${chipsMolestias}</div>
        <p class="hint">Se excluirán siempre de todas las sesiones, sin tener que marcarlas cada día.</p>
      </div>

      <div>
        <p class="lbl">Apariencia</p>
        <div class="seg">${segTema}</div>
        <p class="hint">"Sistema" sigue el modo claro/oscuro de tu dispositivo automáticamente.</p>
      </div>

      <details class="cuenta-plegable">
        <summary>
          <span>Cuenta y sincronización</span>
          <span class="estado-mini" id="cuenta-mini">${miniEstadoCuenta()}</span>
        </summary>
        <div id="bloque-cuenta-inner">${htmlBloqueCuenta()}</div>
      </details>

      ${app.sync.catalogoSoloLectura() ? "" : htmlSubida()}

      <div>
        <p class="lbl">Ejercicios y herramientas</p>
        <button class="btn wide" data-accion="gestor">Gestor de ejercicios</button>
        <p class="hint">Vídeos que faltan, ocultar ejercicios, editar o crear nuevos.</p>
${app.sync.catalogoSoloLectura() ? "" : `        <button class="btn wide" data-accion="asignar-musculos" style="margin-top:10px">Asignar músculos automáticamente</button>
        <p class="hint">Rellena los músculos de los ejercicios que no los tengan, deduciéndolos del nombre. No toca los que ya estén asignados.</p>
        <button class="btn wide" data-accion="colores-goma" style="margin-top:10px">Colores de goma</button>
        <p class="hint">Editar la lista de colores que puedes asignar a los ejercicios con gomas.</p>`}
      </div>
      </div>
      </div>
      <p class="hint" style="text-align:center;margin-top:18px">Base · versión ${VERSION_APP}</p>
      ${htmlNav("ajustes")}
    `;
        if (!animado) {
            animado = true;
            animarEntrada(raiz);
        }
        // El nombre se guarda al terminar de escribir (al salir del campo).
        const campoNombre = raiz.querySelector("#nombre");
        campoNombre?.addEventListener("change", () => {
            void guardar({ nombre: campoNombre.value.trim() === "" ? "Yo" : campoNombre.value.trim() });
        });
    }
    function htmlHabitual(h) {
        const fila = (campo, etiqueta, pista, valor) => `
      <div class="frow">
        <div><div class="nm">${etiqueta}</div>${pista ? `<div class="hint">${pista}</div>` : ""}</div>
        <div class="stp">
          <button data-hab="${campo}" data-dir="-" aria-label="Menos ${etiqueta.toLowerCase()}">−</button>
          <span class="v">${valor}</span>
          <button data-hab="${campo}" data-dir="+" aria-label="Más ${etiqueta.toLowerCase()}">+</button>
        </div>
      </div>`;
        return `
      <div>
        <p class="lbl">Tu entrenamiento habitual</p>
        <p class="hint" style="margin-top:0">Es el que sale en grande en Inicio.</p>
        <div class="chips">${ENFOQUES_DIA.map((e) => `<button class="chip ${h.enfoqueId === e.id ? "on" : ""}" data-hab-enfoque="${e.id}">${esc(e.nombre)}</button>`).join("")}</div>
        ${fila("series", "Series", "", String(h.series))}
        ${fila("minutosPorSerie", "Minutos por serie", "", `${h.minutosPorSerie} min`)}
        ${fila("calentamientoMin", "Calentamiento", "", `${h.calentamientoMin} min`)}
        ${fila("descansoSerieSec", "Descanso entre series", "", `${h.descansoSerieSec} s`)}
        <p class="lbl" style="margin-top:14px">Dentro de la serie</p>
        <div class="seg">
          <button data-hab-modo="tiempo" class="${h.modo === "tiempo" ? "on" : ""}">Por tiempo</button>
          <button data-hab-modo="repeticiones" class="${h.modo === "repeticiones" ? "on" : ""}">Por repeticiones</button>
        </div>
        ${h.modo === "tiempo"
            ? `${fila("workSec", "Trabajo", "cada ejercicio", `${h.workSec} s`)}${fila("restSec", "Descanso", "entre ejercicios", `${h.restSec} s`)}`
            : fila("repeticiones", "Repeticiones", 'avanzas tú con "Hecho"', String(h.repeticiones))}
      </div>`;
    }
    /** Subida de vídeos: la llave de GitHub de ESTE dispositivo. */
    function htmlSubida() {
        const hay = !!leerTokenGithub();
        return `
      <details class="cuenta-plegable" ${hay ? "" : ""}>
        <summary>Subida de vídeos ${hay ? "· activada en este dispositivo" : ""}</summary>
        ${hay
            ? `<p class="hint">Puedes arrastrar vídeos al Gestor de ejercicios y se suben solos a la web.</p>
             <button class="btn wide" data-accion="quitar-llave">Quitar llave de este dispositivo</button>`
            : `<p class="hint" style="margin-top:10px">Para subir vídeos desde la app hace falta una llave de GitHub, una vez por dispositivo:</p>
             <ol class="pasos-llave">
               <li>Abre <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com → nueva llave</a>.</li>
               <li><b>Nombre</b>: por ejemplo "Base · MacBook". <b>Caducidad</b>: 1 año.</li>
               <li><b>Repository access</b>: "Only select repositories" → <b>base</b>.</li>
               <li><b>Permissions</b> → Repository → <b>Contents</b>: "Read and write".</li>
               <li><b>Generate token</b>, cópiala y pégala aquí.</li>
             </ol>
             <input id="a-llave" class="field" type="password" placeholder="github_pat_…" autocomplete="off" style="margin-top:8px" />
             <button class="btn primary wide" data-accion="guardar-llave" style="margin-top:8px">Guardar llave</button>
             <p class="hint">Se guarda solo en este dispositivo y únicamente permite subir archivos al repositorio de Base.</p>`}
      </details>`;
    }
    function guardarHabitual(cambios) {
        if (!usuario)
            return;
        const h = { ...habitualDe(usuario), ...cambios };
        reiniciarHoy();
        void guardar({ habitual: h }).then(() => void app.sync.sincronizar());
    }
    function alPulsar(ev) {
        const boton = ev.target.closest("button");
        if (!boton)
            return;
        if (manejarNav(boton, nav, "ajustes"))
            return;
        if (!usuario)
            return;
        const u = usuario;
        const d = boton.dataset;
        if (d["accion"] === "volver")
            return nav.aInicio();
        if (d["accion"] === "gestor")
            return nav.aGestor();
        if (d["accion"] === "colores-goma") {
            mostrarEditorGomas();
            return;
        }
        if (d["accion"] === "asignar-musculos") {
            void asignarMusculos();
            return;
        }
        if (d["accion"] === "login") {
            aviso("Abriendo Google…");
            void iniciarSesionGoogle().catch((e) => {
                // Mostramos el CÓDIGO real de Firebase (auth/…): un mensaje genérico
                // obliga a diagnosticar a ciegas. El código dice exactamente qué mirar.
                const err = e;
                const codigo = err?.code ?? "";
                if (/popup-blocked|popup_blocked/i.test(codigo) || /popup/i.test(err?.message ?? "")) {
                    aviso("El navegador bloqueó la ventana de Google.");
                }
                else if (/popup-closed|cancelled-popup/i.test(codigo)) {
                    aviso("Se cerró la ventana de Google antes de terminar.");
                }
                else if (codigo === "auth/unauthorized-domain") {
                    aviso("Este dominio no está autorizado en Firebase.");
                }
                else if (codigo === "auth/operation-not-allowed") {
                    aviso("El acceso con Google no está habilitado en el proyecto.");
                }
                else {
                    aviso(codigo ? `No se pudo entrar · ${codigo}` : "No se pudo iniciar sesión.");
                }
            });
            return;
        }
        if (d["accion"] === "logout") {
            void cerrarSesion()
                .then(() => aviso("Sesión cerrada."))
                .catch(() => aviso("No se pudo cerrar sesión."));
            return;
        }
        if (d["accion"] === "guardar-llave") {
            const valor = raiz.querySelector("#a-llave")?.value.trim() ?? "";
            if (!valor) {
                aviso("Pega primero la llave.");
                return;
            }
            aviso("Comprobando la llave…");
            void probarTokenGithub(valor).then((r) => {
                if (!r.ok) {
                    aviso(r.motivo ?? "La llave no funciona.");
                    return;
                }
                guardarTokenGithub(valor);
                aviso("Llave guardada. Ya puedes subir vídeos desde el Gestor.");
                pintar();
            });
            return;
        }
        if (d["accion"] === "quitar-llave") {
            void confirmar({
                titulo: "¿Quitar la llave?",
                texto: "Este dispositivo dejará de poder subir vídeos. Para anularla del todo, bórrala también en GitHub.",
                aceptar: "Quitar",
                cancelar: "Cancelar",
                peligro: true,
            }).then((ok) => {
                if (!ok)
                    return;
                guardarTokenGithub(null);
                aviso("Llave quitada de este dispositivo.");
                pintar();
            });
            return;
        }
        if (d["accion"] === "recomprobar-dueno") {
            void app.sync.recomprobarDueno().then((si) => {
                aviso(si === true ? "Puedes editar el catálogo común." : si === false ? "El catálogo común es de solo lectura para esta cuenta." : "No se pudo comprobar ahora (¿sin conexión?).");
                actualizarBloqueCuenta();
            });
            return;
        }
        if (d["accion"] === "sync-ahora") {
            aviso("Sincronizando…");
            void app.sync.sincronizar();
            return;
        }
        if (d["accion"] === "copiar-uid") {
            const uid = user?.uid;
            if (uid) {
                void navigator.clipboard?.writeText(uid).then(() => aviso("UID copiado."), () => aviso(uid));
            }
            return;
        }
        if (d["habEnfoque"])
            return guardarHabitual({ enfoqueId: d["habEnfoque"] });
        if (d["habModo"])
            return guardarHabitual({ modo: d["habModo"] });
        if (d["hab"]) {
            const campo = d["hab"];
            const lim = LIM_HABITUAL[campo];
            const actual = habitualDe(u)[campo];
            const nuevo = clamp(actual + (d["dir"] === "+" ? lim.paso : -lim.paso), lim.min, lim.max);
            return guardarHabitual({ [campo]: nuevo });
        }
        if (d["objetivo"]) {
            return void guardar({ objetivoSemanal: clamp(u.objetivoSemanal + (d["objetivo"] === "+1" ? 1 : -1), 1, 7) });
        }
        if (d["zona"]) {
            const zona = d["zona"];
            const lista = u.molestiasPermanentes.includes(zona)
                ? u.molestiasPermanentes.filter((z) => z !== zona)
                : [...u.molestiasPermanentes, zona];
            return void guardar({ molestiasPermanentes: lista });
        }
        if (d["tema"]) {
            fijarTema(d["tema"]);
            pintar();
        }
    }
    async function preparar() {
        usuario = await app.repos.usuarios.obtenerActivo();
        pintar();
    }
    /**
     * Rellena los músculos que falten deduciéndolos del nombre del ejercicio.
     * Solo toca los que están vacíos: lo que ya hayas ajustado a mano se respeta.
     */
    async function asignarMusculos() {
        const catalogo = cargarCatalogo();
        const pendientes = catalogo.filter((e) => (e.musculos ?? []).length === 0);
        if (pendientes.length === 0) {
            aviso("Todos tus ejercicios ya tienen músculos asignados.");
            return;
        }
        const propuestas = [];
        let movilidad = 0;
        let sinReconocer = 0;
        for (const e of pendientes) {
            const r = inferirMusculos(e.nombre);
            if (r.sinReconocer) {
                sinReconocer++;
                continue;
            }
            if (r.esMovilidad || r.musculos.length === 0) {
                movilidad++;
                continue;
            }
            propuestas.push({ e, musculos: r.musculos });
        }
        const ok = await confirmarResumen({
            titulo: "Asignar músculos",
            texto: "Se deducen del nombre de cada ejercicio. Luego puedes ajustarlos uno a uno en el Gestor.",
            filas: [
                { etiqueta: "Se van a asignar", valor: `${propuestas.length} ejercicios` },
                { etiqueta: "Movilidad (se dejan sin músculos)", valor: `${movilidad}` },
                { etiqueta: "No reconocidos (repásalos a mano)", valor: `${sinReconocer}`, ojo: sinReconocer > 0 },
            ],
            aceptar: "Asignar",
            cancelar: "Cancelar",
        });
        if (!ok)
            return;
        for (const { e, musculos } of propuestas) {
            if (esAnadido(e.id)) {
                actualizarAnadido({ ...e, musculos });
            }
            else {
                guardarOverride(e.id, { musculos });
            }
        }
        aviso(`Listo: ${propuestas.length} ejercicios con músculos asignados.`);
    }
    raiz.addEventListener("click", alPulsar);
    raiz.innerHTML = `<p class="cargando">Cargando…</p>`;
    void preparar();
    return () => {
        raiz.removeEventListener("click", alPulsar);
        desuscribirSync();
    };
}
