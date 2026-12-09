import type { Sustituto } from "../domain/usecases/sustituir-ejercicio.js";
import type { Material } from "../domain/entities/tipos.js";
import { ZONA_TRABAJO_ETIQUETA, MATERIALES_UI, materialUIActivo } from "../domain/entities/tipos.js";
import { materialOk } from "../domain/usecases/filtros.js";
import { zonaTrabajoDe } from "../data/overrides.js";
import { esc, protegerDeArrastre } from "./comunes.js";
import { mostrarDetalleEjercicio } from "./detalle-ejercicio.js";

/**
 * SELECTOR DE EJERCICIO (lista previa, dic 2026).
 *
 * Sirve para CAMBIAR un ejercicio y para AÑADIR uno. Al cambiar hay tres
 * pestañas:
 *   - Misma zona: equivalentes (lo de siempre), de 3 en 3.
 *   - Cualquiera: de otras zonas, alternándolas (p. ej. una pierna por bíceps).
 *   - Buscar: escribe el nombre y elige el que quieras.
 * Al añadir solo hay buscador (con la lista completa si no escribes nada).
 */

type Pestana = "misma" | "cualquiera" | "buscar";

export interface OpcionesSelector {
  titulo: string;
  subtitulo: string;
  /** null = solo buscador (añadir, o calentamiento). */
  pestanas: { misma: Sustituto[]; cualquiera: Sustituto[] } | null;
  buscar: (texto: string) => Sustituto[];
  /** Material marcado hoy, para avisar si un resultado necesita otro. */
  material: Material[];
  textoAccion: string;
}

const POR_PAGINA = 3;

export function abrirSelectorEjercicio(op: OpcionesSelector, alElegir: (s: Sustituto) => void): void {
  let pestana: Pestana = op.pestanas ? "misma" : "buscar";
  let pagina = 0;
  let texto = "";
  let visibles: Sustituto[] = [];

  const velo = document.createElement("div");
  velo.className = "velo";
  const gesto = protegerDeArrastre(velo);

  function aviso(s: Sustituto): string {
    if (materialOk(s.ejercicio, op.material)) return "";
    const falta = MATERIALES_UI.filter((m) => materialUIActivo(m, s.ejercicio.materiales)).map((m) => m.nombre);
    return falta.length ? ` · necesita ${falta.join(" o ")}` : "";
  }

  function tarjeta(s: Sustituto, i: number): string {
    const zona = ZONA_TRABAJO_ETIQUETA[zonaTrabajoDe(s.ejercicio)];
    const lados = s.ejercicio.porLados ? " · 2 lados" : "";
    // Tocar el nombre = ver el ejercicio (vídeo y explicación).
    // El botón de la derecha = elegirlo. Separados para no asignar sin querer.
    return `
      <div class="sel-fila">
        <button class="sel-ver" data-ver="${i}" aria-label="Ver ${esc(s.ejercicio.nombre)}">
          <span class="sust-cand-n">${esc(s.ejercicio.nombre)}</span>
          <span class="sust-cand-s">${esc(zona)}${esc(lados)}<span class="sel-aviso">${esc(aviso(s))}</span> · <span class="sel-vertxt">ver</span></span>
        </button>
        <button class="sel-elegir" data-elegir="${i}">${esc(op.textoAccion)}</button>
      </div>`;
  }

  function calcular(): { lista: Sustituto[]; hayMas: boolean } {
    if (pestana === "buscar") {
      return { lista: op.buscar(texto), hayMas: false };
    }
    const todos = op.pestanas ? op.pestanas[pestana] : [];
    if (todos.length === 0) return { lista: [], hayMas: false };
    const ini = (pagina * POR_PAGINA) % todos.length;
    return { lista: todos.slice(ini, ini + POR_PAGINA), hayMas: todos.length > POR_PAGINA };
  }

  function htmlResultados(): string {
    const { lista, hayMas } = calcular();
    visibles = lista;
    const vacio =
      pestana === "buscar"
        ? texto.trim() ? "Nada con ese nombre." : ""
        : "No hay alternativas con el material de hoy. Prueba en Buscar.";
    return `
      <div class="sust-lista">${lista.length ? lista.map(tarjeta).join("") : `<p class="hint">${esc(vacio)}</p>`}</div>
      ${hayMas ? `<button class="btn wide" data-accion="otras" style="margin-top:10px">Ver otras 3</button>` : ""}`;
  }

  function render(): void {
    const seg = op.pestanas
      ? `<div class="seg sel-tabs">
           <button data-pestana="misma" class="${pestana === "misma" ? "on" : ""}">Misma zona</button>
           <button data-pestana="cualquiera" class="${pestana === "cualquiera" ? "on" : ""}">Cualquiera</button>
           <button data-pestana="buscar" class="${pestana === "buscar" ? "on" : ""}">Buscar</button>
         </div>`
      : "";
    const buscador =
      pestana === "buscar"
        ? `<input class="field sel-buscar" type="search" placeholder="Nombre: curl, plancha, sentadilla…" value="${esc(texto)}" autocomplete="off" enterkeyhint="search" />`
        : "";
    velo.innerHTML = `
      <div class="panel sel-panel" role="dialog" aria-label="${esc(op.titulo)}">
        <div class="panel-hd">
          <div>
            <p class="lbl" style="margin:0">${esc(op.titulo)}</p>
            ${op.subtitulo ? `<h2 style="margin-top:2px">${esc(op.subtitulo)}</h2>` : ""}
          </div>
          <button class="panel-x" data-accion="cancelar" aria-label="Cerrar">✕</button>
        </div>
        ${seg}
        ${buscador}
        <div class="sel-resultados">${htmlResultados()}</div>
      </div>`;
    const input = velo.querySelector<HTMLInputElement>(".sel-buscar");
    if (input) {
      input.addEventListener("input", () => {
        texto = input.value;
        // Solo se repintan los resultados: así el teclado no se cierra.
        const cont = velo.querySelector<HTMLElement>(".sel-resultados");
        if (cont) cont.innerHTML = htmlResultados();
      });
      // En "Añadir" el buscador se abre listo para escribir.
      if (!op.pestanas || pestana === "buscar") window.setTimeout(() => input.focus(), 60);
    }
  }

  velo.addEventListener("click", (ev) => {
    const objetivo = ev.target as HTMLElement;
    if (objetivo === velo && gesto.fueArrastre(ev)) return;
    if (objetivo === velo || objetivo.closest("[data-accion='cancelar']")) {
      velo.remove();
      return;
    }
    const tab = objetivo.closest<HTMLElement>("[data-pestana]");
    if (tab) {
      pestana = tab.dataset["pestana"] as Pestana;
      pagina = 0;
      render();
      return;
    }
    if (objetivo.closest("[data-accion='otras']")) {
      pagina++;
      const cont = velo.querySelector<HTMLElement>(".sel-resultados");
      if (cont) cont.innerHTML = htmlResultados();
      return;
    }
    const ver = objetivo.closest<HTMLElement>("[data-ver]");
    if (ver) {
      const s = visibles[Number(ver.dataset["ver"])];
      if (s) mostrarDetalleEjercicio({ ejercicio: s.ejercicio, variante: s.variante });
      return;
    }
    const elegir = objetivo.closest<HTMLElement>("[data-elegir]");
    if (elegir) {
      const s = visibles[Number(elegir.dataset["elegir"])];
      if (s) {
        velo.remove();
        alElegir(s);
      }
    }
  });

  render();
  document.body.appendChild(velo);
}
