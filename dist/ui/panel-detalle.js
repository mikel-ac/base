import { generarSesion } from "../domain/usecases/generar-sesion.js";
import { candidatosSustitucion } from "../domain/usecases/sustituir-ejercicio.js";
import { aviso, esc, protegerDeArrastre } from "./comunes.js";
import { confirmar } from "./dialogo.js";
import { mostrarDetalleEjercicio } from "./detalle-ejercicio.js";
import { abrirSelectorSustitucion } from "./selector-sustitucion.js";
/**
 * PANEL DE DETALLE de una sesión generada: listado completo con Regenerar,
 * Empezar y SUSTITUCIÓN por ejercicio. Lo comparten "Ver detalle" (inicio),
 * "Generar sesión" (configurador) y los planes (config + a medida).
 *
 * Sustituir: cada ejercicio tiene un botón que lo cambia por otro equivalente
 * al toque (mismo patrón, viable con el material/molestias/nivel del plan, sin
 * repetir). Es una edición EN MEMORIA sobre este plan; si el usuario cierra sin
 * empezar, no persiste nada. Al empezar, se usa el plan ya con las sustituciones.
 */
export function mostrarDetallePlan(catalogo, planInicial, titulo, alEmpezar, 
/**
 * Cómo hacer "Otra lista". Sin indicar: sesión corrida con la misma
 * configuración. null: no se ofrece (entrenamientos a medida, cuyos
 * ejercicios los eligió el usuario). Las series pasan su propio generador
 * para que la lista nueva siga siendo de series (antes salía una sesión
 * corrida enorme sin vueltas).
 */
regenerar) {
    let plan = {
        ...planInicial,
        calentamiento: [...planInicial.calentamiento],
        principal: [...planInicial.principal],
    };
    const velo = document.createElement("div");
    velo.className = "velo";
    function filaHTML(a, bloque, i) {
        return `<li data-bloque="${bloque}" data-i="${i}">
      <span class="li-txt">${esc(a.ejercicio.nombre)} <span class="var">· ${esc(a.variante.nombre)}</span></span>
      <button class="sustituir" data-sust="${bloque}:${i}" aria-label="Sustituir por otro ejercicio" title="Sustituir">⟳</button>
    </li>`;
    }
    function render() {
        velo.innerHTML = `
      <div class="panel" role="dialog" aria-label="Detalle de la sesión">
        <div class="panel-hd">
          <h2>${esc(titulo)}</h2>
          <button class="panel-x" data-accion="cerrar-panel" aria-label="Cerrar">✕</button>
        </div>
        <p class="sub">${plan.circuito
            ? `${plan.circuito.vueltas} series · ${plan.cfg.calentamientoMin} min de calentamiento · ${plan.circuito.modo === "repeticiones" ? `${plan.circuito.repeticiones ?? 12} repeticiones` : `${plan.cfg.workSec}/${plan.cfg.restSec}s`}`
            : `${plan.cfg.durMin} min + ${plan.cfg.calentamientoMin} de calentamiento · intervalos de ${plan.cfg.workSec}/${plan.cfg.restSec}s`}</p>
        <p class="sub">Toca un ejercicio para su detalle, o &#10227; para cambiarlo por otro.</p>
        ${plan.calentamiento.length > 0 ? `<h3>Calentamiento</h3>
        <ol>${plan.calentamiento.map((a, i) => filaHTML(a, "calentamiento", i)).join("")}</ol>` : ""}
        <h3>${plan.circuito ? `La serie · se repite ${plan.circuito.vueltas} ${plan.circuito.vueltas === 1 ? "vez" : "veces"} (${plan.principal.length})` : `Entrenamiento (${plan.principal.length})`}</h3>
        <ol>${plan.principal.map((a, i) => filaHTML(a, "principal", i)).join("")}</ol>
        <div class="row">
          ${regenerar === null ? "" : `<button class="btn" data-accion="regenerar">Otra lista</button>`}
          <button class="btn primary" data-accion="empezar">Empezar</button>
        </div>
      </div>`;
    }
    function idsUsados() {
        return [...plan.calentamiento, ...plan.principal].map((a) => a.ejercicio.id);
    }
    function sustituir(bloque, i) {
        const lista = bloque === "calentamiento" ? plan.calentamiento : plan.principal;
        const actual = lista[i];
        if (!actual)
            return;
        const todos = candidatosSustitucion(actual.ejercicio, {
            catalogo,
            usados: idsUsados(),
            nivel: plan.cfg.nivel,
            material: plan.cfg.material,
            molestias: plan.cfg.molestias,
            bajoImpacto: plan.cfg.bajoImpacto,
        });
        if (todos.length === 0) {
            aviso("No hay ningún ejercicio alternativo disponible.");
            return;
        }
        abrirSelectorSustitucion(actual.ejercicio.nombre, todos, (elegido) => {
            lista[i] = { ejercicio: elegido.ejercicio, variante: elegido.variante };
            render();
            const fila = velo.querySelector(`li[data-bloque="${bloque}"][data-i="${i}"]`);
            if (fila) {
                fila.classList.add("sust-flash");
                window.setTimeout(() => fila.classList.remove("sust-flash"), 420);
            }
        });
    }
    // Un toque en el velo (fondo) cierra la previsualización, pero solo si es un
    // toque de verdad: al hacer scroll el dedo puede acabar sobre el velo y el
    // navegador lo reportaba como click, cerrando la sesión que revisabas.
    const gesto = protegerDeArrastre(velo);
    /** Cierra pidiendo confirmación: se pierde la sesión que estabas revisando. */
    function pedirCierre() {
        void confirmar({
            titulo: "¿Descartar esta sesión?",
            texto: "Perderás los cambios que hayas hecho aquí, incluidas las sustituciones.",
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
            // Si el gesto fue un arrastre (scroll), no cerramos.
            if (gesto.fueArrastre(ev))
                return;
            pedirCierre();
            return;
        }
        const sust = objetivo.closest("[data-sust]");
        if (sust) {
            const partes = sust.dataset["sust"].split(":");
            sustituir(partes[0], Number(partes[1]));
            return;
        }
        const accion = objetivo.closest("[data-accion]")?.dataset["accion"];
        if (accion === "cerrar-panel") {
            pedirCierre();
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
            return;
        }
        const li = objetivo.closest("li[data-bloque]");
        if (li && !objetivo.closest("[data-sust]")) {
            const bloque = li.dataset["bloque"];
            const i = Number(li.dataset["i"]);
            const a = (bloque === "calentamiento" ? plan.calentamiento : plan.principal)[i];
            if (a)
                mostrarDetalleEjercicio(a);
        }
    });
    render();
    document.body.appendChild(velo);
}
