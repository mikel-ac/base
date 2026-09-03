import { NIVEL_MAX, NIVEL_MIN, TODAS_ZONAS, TODOS_MATERIALES, MATERIAL_ETIQUETA } from "../domain/entities/tipos.js";
import { numEjerciciosPara } from "../domain/usecases/generar-sesion.js";
import { clamp, redondear2 } from "../core/util.js";
import { animarEntrada, aviso, esc } from "./comunes.js";
import { mostrarDetallePlan } from "./panel-detalle.js";
import { confirmarResumen, pedirTexto } from "./dialogo.js";
import { ENFOQUES_DIA, generarCircuito } from "../domain/usecases/generar-circuito.js";
/** Etiquetas legibles del tipo de entrenamiento (para el repaso previo). */
const FOCUS_ETIQUETA = {
    fuerza: "Fuerza",
    cardio: "Cardio",
    movilidad: "Movilidad",
};
/**
 * PANTALLA "MONTAR A MEDIDA" con la capa visual Bloques: chips píldora,
 * segmentado de nivel, toggle, disclosure "Hoy me molesta algo" (plegado)
 * y steppers en filas, como el mockup. El estado sigue viviendo en
 * ConfiguradorStore; esto solo pinta y traduce toques.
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
const ETIQUETA_ZONA_TRABAJO = {
    todo: "Todo el cuerpo",
    core: "Core",
    pierna_gluteo: "Pierna y glúteo",
    tren_superior: "Tren superior",
};
const AJUSTE_NIVEL_DIA = 0.5;
const LIMITES = {
    durMin: { min: 5, max: 60, paso: 5 },
    calentamientoMin: { min: 0, max: 10, paso: 1 },
    workSec: { min: 20, max: 90, paso: 5 },
    restSec: { min: 0, max: 60, paso: 5 },
};
let perfilPrecargado = false;
export function montarConfigurador(ctx, nav) {
    const { raiz, app, catalogo } = ctx;
    const configurador = app.stores.configurador;
    let usuario = null;
    let molestiasAbierto = false;
    let animado = false;
    raiz.classList.add("sin-nav");
    function nivelSuave(u) {
        return redondear2(clamp(u.nivel - AJUSTE_NIVEL_DIA, NIVEL_MIN, NIVEL_MAX));
    }
    function nivelFuerte(u) {
        return redondear2(clamp(u.nivel + AJUSTE_NIVEL_DIA, NIVEL_MIN, NIVEL_MAX));
    }
    function pintar(s) {
        if (!usuario)
            return;
        const u = usuario;
        const chip = (dataset, valor, etiqueta, activo) => `<button class="chip ${activo ? "on" : ""}" data-${dataset}="${valor}">${etiqueta}</button>`;
        const eleccionNivel = s.nivelDia === null ? "perfil" : s.nivelDia < u.nivel ? "suave" : s.nivelDia > u.nivel ? "fuerte" : "perfil";
        const abierto = molestiasAbierto || s.molestiasHoy.length > 0;
        const filaStepper = (campo, etiqueta, unidad) => `
      <div class="frow">
        <span class="nm">${etiqueta}</span>
        <div class="stp">
          <button data-tiempo="${campo}" data-direccion="-" aria-label="Menos ${etiqueta.toLowerCase()}">−</button>
          <span class="v">${s[campo]} ${unidad}</span>
          <button data-tiempo="${campo}" data-direccion="+" aria-label="Más ${etiqueta.toLowerCase()}">+</button>
        </div>
      </div>`;
        const numEjercicios = numEjerciciosPara(s.durMin, s.workSec, s.restSec);
        raiz.innerHTML = `
      <button class="back" data-accion="volver">← Inicio</button>
      <h1 class="scr-title">Montar a medida</h1>

      <div>
        <p class="lbl">Tipo de sesión</p>
        <div class="seg">
          <button data-modo-sesion="corrida" class="${!s.circuito ? "on" : ""}">Sesión corrida</button>
          <button data-modo-sesion="circuito" class="${s.circuito ? "on" : ""}">Por circuito</button>
        </div>
        <p class="hint">${s.circuito
            ? "Una vuelta de ejercicios con lógica muscular, que repites varias veces."
            : "Ejercicios encadenados sin repetir vueltas, repartidos por patrón."}</p>
      </div>

      <div>
        <p class="lbl">Material</p>
        <div class="chips">
          ${TODOS_MATERIALES.map((m) => chip("material", m, MATERIAL_ETIQUETA[m], s.material.includes(m))).join("")}
        </div>
      </div>

      ${s.circuito ? `
        <p class="lbl">Grupos del día</p>
        <div class="chips">${ENFOQUES_DIA.map((e) => `<button class="chip ${s.enfoqueId === e.id ? "on" : ""}" data-enfoque="${e.id}">${esc(e.nombre)}</button>`).join("")}</div>

        <p class="lbl" style="margin-top:14px">Minutos por vuelta</p>
        <div class="chips">${[8, 10, 12, 15, 20].map((m) => `<button class="chip ${s.minutosPorVuelta === m ? "on" : ""}" data-minvuelta="${m}">${m} min</button>`).join("")}</div>

        <div class="stp" style="margin-top:14px">
          <div><div class="nm">Vueltas</div><div class="hint">veces que repites la vuelta</div></div>
          <div class="stp-c">
            <button data-accion="vueltas-menos" aria-label="Menos vueltas">−</button>
            <span class="v">${s.vueltas}</span>
            <button data-accion="vueltas-mas" aria-label="Más vueltas">+</button>
          </div>
        </div>

        <p class="lbl" style="margin-top:14px">Descanso entre vueltas</p>
        <div class="chips">${[30, 45, 60, 90, 120].map((d) => `<button class="chip ${s.descansoVueltaSec === d ? "on" : ""}" data-descvuelta="${d}">${d}s</button>`).join("")}</div>

        <p class="lbl" style="margin-top:14px">Dentro de la vuelta</p>
        <div class="chips">
          <button class="chip ${s.modoCircuito === "tiempo" ? "on" : ""}" data-modocirc="tiempo">Por tiempo</button>
          <button class="chip ${s.modoCircuito === "repeticiones" ? "on" : ""}" data-modocirc="repeticiones">Por repeticiones</button>
        </div>
        ${s.modoCircuito === "repeticiones" ? `
          <div class="stp" style="margin-top:10px">
            <div><div class="nm">Repeticiones</div><div class="hint">avanzas tú con "Hecho"</div></div>
            <div class="stp-c">
              <button data-accion="reps-menos" aria-label="Menos repeticiones">−</button>
              <span class="v">${s.repeticiones}</span>
              <button data-accion="reps-mas" aria-label="Más repeticiones">+</button>
            </div>
          </div>` : ""}
      ` : ""}

      ${!s.circuito ? `
      <div>
        <p class="lbl">Enfoque · elige uno o varios</p>
        <div class="chips">
          ${chip("focus", "fuerza", "Fuerza", s.focus.includes("fuerza"))}
          ${chip("focus", "cardio", "Cardio", s.focus.includes("cardio"))}
          ${chip("focus", "movilidad", "Movilidad", s.focus.includes("movilidad"))}
        </div>
      </div>

      <div>
        <p class="lbl">Zona de trabajo</p>
        <div class="chips">
          ${Object.keys(ETIQUETA_ZONA_TRABAJO)
            .map((z) => chip("zona-trabajo", z, ETIQUETA_ZONA_TRABAJO[z], s.zonaTrabajo === z))
            .join("")}
        </div>
        ${s.zonaTrabajo !== "todo" ? `<p class="hint">Sesión centrada en esa zona. En sesiones largas se repiten ejercicios en circuito.</p>` : ""}
      </div>
      ` : ""}

      <div>
        <p class="lbl">Nivel de hoy</p>
        <div class="seg">
          <button data-nivel="suave" class="${eleccionNivel === "suave" ? "on" : ""}">Suave</button>
          <button data-nivel="perfil" class="${eleccionNivel === "perfil" ? "on" : ""}">Mi nivel (${u.nivel.toFixed(1)})</button>
          <button data-nivel="fuerte" class="${eleccionNivel === "fuerte" ? "on" : ""}">Fuerte</button>
        </div>
        <p class="hint">Solo para hoy. Tu nivel guardado no cambia.</p>
      </div>


      <div class="frow">
        <div>
          <div class="nm">Bajo impacto</div>
          <div class="hint">sin saltos, suelo silencioso</div>
        </div>
        <button class="tgl ${s.bajoImpacto ? "on" : ""}" data-accion="bajo-impacto" aria-pressed="${s.bajoImpacto}" aria-label="Bajo impacto"><i></i></button>
      </div>

      <div>
        <button class="disc" data-accion="molestias-toggle" aria-expanded="${abierto}">
          Hoy me molesta algo <span class="plus">${abierto ? "−" : "+"}</span>
          ${s.molestiasHoy.length > 0 ? `<span style="text-transform:none;letter-spacing:0;">· ${esc(s.molestiasHoy.map((z) => ETIQUETA_ZONA[z]).join(", "))}</span>` : ""}
        </button>
        ${abierto
            ? `<div class="chips" style="margin-top:10px;">${TODAS_ZONAS.map((z) => chip("zona", z, ETIQUETA_ZONA[z], s.molestiasHoy.includes(z))).join("")}</div>
               <p class="hint">Solo para hoy. Las permanentes se ajustan en Ajustes y se aplican siempre.</p>`
            : ""}
      </div>

      <div>
        <p class="lbl">Duración</p>
        ${filaStepper("calentamientoMin", "Calentamiento", "min")}
        ${s.circuito
            ? `<div class="frow">
                 <div>
                   <div class="nm">Entrenamiento</div>
                   <div class="hint">${s.vueltas} vueltas × ${s.minutosPorVuelta} min</div>
                 </div>
                 <div class="derivado">${s.minutosPorVuelta * s.vueltas} min</div>
               </div>
               <p class="hint">Lo marca el circuito: cambia las vueltas o los minutos por vuelta para ajustarlo.</p>`
            : filaStepper("durMin", "Entrenamiento", "min")}
      </div>

      ${s.circuito && s.modoCircuito === "repeticiones"
            ? ""
            : `<div>
              <p class="lbl">Intervalos · cada ejercicio</p>
              ${filaStepper("workSec", "Trabajo", "s")}
              ${filaStepper("restSec", "Descanso", "s")}
              <p class="hint">${s.circuito
                ? `Con estos tiempos, cada vuelta tendrá unos ${Math.max(3, Math.round((s.minutosPorVuelta * 60) / (s.workSec + s.restSec)))} ejercicios.`
                : `Con estos tiempos: ${numEjercicios} ejercicios de entrenamiento.`}</p>
            </div>`}

      <button class="btn primary wide" data-accion="generar" style="margin-top:6px;">Generar sesión</button>
      <button class="btn wide" data-accion="guardar-plan">Guardar plantilla</button>
    `;
        if (!animado) {
            animado = true;
            animarEntrada(raiz);
        }
    }
    function alPulsar(ev) {
        const boton = ev.target.closest("button");
        if (!boton || !usuario)
            return;
        const u = usuario;
        const d = boton.dataset;
        // Chips y toggles: cambian la clase .on EN EL SITIO (para que la transición
        // CSS se vea) y guardan el estado en silencio, sin repintar toda la vista.
        if (d["modo-sesion"]) {
            configurador.fijarCircuito({ circuito: d["modo-sesion"] === "circuito" });
            return;
        }
        if (d["enfoque"]) {
            configurador.fijarCircuito({ enfoqueId: d["enfoque"] });
            return;
        }
        if (d["minvuelta"]) {
            configurador.fijarCircuito({ minutosPorVuelta: Number(d["minvuelta"]) });
            return;
        }
        if (d["descvuelta"]) {
            configurador.fijarCircuito({ descansoVueltaSec: Number(d["descvuelta"]) });
            return;
        }
        if (d["modocirc"]) {
            configurador.fijarCircuito({ modoCircuito: d["modocirc"] });
            return;
        }
        if (d["focus"]) {
            boton.classList.toggle("on");
            return configurador.alternarFocusSil(d["focus"]);
        }
        if (d["zonaTrabajo"])
            return configurador.fijarZonaTrabajo(d["zonaTrabajo"]);
        if (d["material"]) {
            boton.classList.toggle("on");
            return configurador.alternarMaterialSil(d["material"]);
        }
        if (d["zona"]) {
            boton.classList.toggle("on");
            return configurador.alternarMolestiaHoySil(d["zona"]);
        }
        if (d["nivel"]) {
            const grupo = boton.parentElement;
            if (grupo)
                grupo.querySelectorAll("button").forEach((b) => b.classList.remove("on"));
            boton.classList.add("on");
            if (d["nivel"] === "suave")
                configurador.fijarNivelDiaSil(nivelSuave(u));
            else if (d["nivel"] === "perfil")
                configurador.fijarNivelDiaSil(null);
            else if (d["nivel"] === "fuerte")
                configurador.fijarNivelDiaSil(nivelFuerte(u));
            return;
        }
        if (d["tiempo"]) {
            const campo = d["tiempo"];
            const limite = LIMITES[campo];
            const delta = d["direccion"] === "+" ? limite.paso : -limite.paso;
            const valor = clamp(configurador.obtener()[campo] + delta, limite.min, limite.max);
            return configurador.fijarTiempos({ [campo]: valor });
        }
        switch (d["accion"]) {
            case "volver":
                nav.aInicio();
                break;
            case "vueltas-menos":
                configurador.fijarCircuito({ vueltas: Math.max(1, configurador.obtener().vueltas - 1) });
                break;
            case "vueltas-mas":
                configurador.fijarCircuito({ vueltas: Math.min(10, configurador.obtener().vueltas + 1) });
                break;
            case "reps-menos":
                configurador.fijarCircuito({ repeticiones: Math.max(2, configurador.obtener().repeticiones - 1) });
                break;
            case "reps-mas":
                configurador.fijarCircuito({ repeticiones: Math.min(50, configurador.obtener().repeticiones + 1) });
                break;
            case "bajo-impacto": {
                const nuevo = !configurador.obtener().bajoImpacto;
                boton.classList.toggle("on", nuevo);
                boton.setAttribute("aria-pressed", String(nuevo));
                configurador.fijarBajoImpactoSil(nuevo);
                break;
            }
            case "molestias-toggle":
                molestiasAbierto = !molestiasAbierto;
                pintar(configurador.obtener());
                break;
            case "generar": {
                // Repaso previo: material y tipo de entrenamiento son los campos que
                // más se pasan por alto (p. ej. tener gomas y no marcarlas).
                const s = configurador.obtener();
                const sinMaterial = s.material.length === 0;
                void confirmarResumen({
                    titulo: "Antes de generar",
                    texto: "Repasa lo que vas a usar. Si algo no cuadra, edítalo.",
                    filas: [
                        {
                            etiqueta: "Material disponible",
                            valor: sinMaterial
                                ? "Ninguno (solo peso corporal)"
                                : s.material.map((m) => MATERIAL_ETIQUETA[m]).join(", "),
                            ojo: sinMaterial,
                        },
                        {
                            etiqueta: "Tipo de entrenamiento",
                            valor: s.focus.length > 0 ? s.focus.map((f) => FOCUS_ETIQUETA[f] ?? f).join(" + ") : "Sin definir",
                            ojo: s.focus.length === 0,
                        },
                    ],
                    aceptar: "Generar",
                    cancelar: "Editar",
                }).then((seguir) => {
                    if (!seguir)
                        return;
                    if (s.circuito) {
                        // Circuito: una vuelta con lógica muscular, repetida N veces.
                        const cfg = configurador.configPara(u);
                        const res = generarCircuito(catalogo, {
                            ...cfg,
                            // La duración la marca el circuito, no el control de minutos.
                            durMin: s.minutosPorVuelta * s.vueltas,
                            minutosPorVuelta: s.minutosPorVuelta,
                            vueltas: s.vueltas,
                            descansoVueltaSec: s.descansoVueltaSec,
                            enfoqueId: s.enfoqueId,
                        }, Math.random);
                        if (!res.ok) {
                            aviso(res.error);
                            return;
                        }
                        const plan = {
                            ...res.valor,
                            circuito: {
                                vueltas: s.vueltas,
                                descansoVueltaSec: s.descansoVueltaSec,
                                modo: s.modoCircuito,
                                ...(s.modoCircuito === "repeticiones" ? { repeticiones: s.repeticiones } : {}),
                            },
                        };
                        const enf = ENFOQUES_DIA.find((e) => e.id === s.enfoqueId)?.nombre ?? "Circuito";
                        mostrarDetallePlan(catalogo, plan, `${enf} · ${s.vueltas} vueltas`, (p) => nav.aSesion(p));
                        return;
                    }
                    const res = configurador.generar(catalogo, u);
                    if (res.ok)
                        mostrarDetallePlan(catalogo, res.valor, "Tu sesión a medida", (p) => nav.aSesion(p));
                    else
                        aviso(res.error);
                });
                break;
            }
            case "guardar-plan": {
                void pedirTexto({
                    titulo: "Guardar plantilla",
                    texto: "Ponle un nombre para reconocerla en la pestaña Planes.",
                    placeholder: "Por ejemplo: Mañanas suaves",
                    aceptar: "Guardar",
                }).then((nombre) => {
                    // null = cancelado. Cadena vacía = nombre en blanco: no guardamos.
                    if (nombre === null)
                        return;
                    if (nombre.trim() === "") {
                        aviso("Ponle un nombre a la plantilla.");
                        return;
                    }
                    void app.stores.planes
                        .guardar(u.id, nombre.trim(), configurador.configPara(u))
                        .then(() => aviso("Plantilla guardada. La verás en la pestaña Planes."))
                        .catch(() => aviso("No se pudo guardar la plantilla."));
                });
                break;
            }
        }
    }
    async function preparar() {
        usuario = await app.repos.usuarios.obtenerActivo();
        if (!perfilPrecargado) {
            configurador.desdePerfil(usuario);
            perfilPrecargado = true;
        }
        pintar(configurador.obtener());
    }
    raiz.addEventListener("click", alPulsar);
    const desuscribir = configurador.suscribir((s) => pintar(s));
    raiz.innerHTML = `<p class="cargando">Cargando…</p>`;
    void preparar();
    return () => {
        desuscribir();
        raiz.removeEventListener("click", alPulsar);
        raiz.classList.remove("sin-nav");
        document.querySelector(".velo")?.remove();
    };
}
