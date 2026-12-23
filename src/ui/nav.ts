import type { Nav } from "./main.js";

/**
 * NAVEGACIÓN: barra inferior en el móvil y menú lateral en escritorio (CSS).
 * En escritorio hay una entrada más, "Ejercicios", que lleva al Gestor.
 * La pestaña activa se marca con color (oliva/acento) y el icono elevado.
 * Sin indicadores deslizantes: nada se superpone a nada (decisión de diseño).
 */

export type Pestana = "inicio" | "historial" | "planes" | "gestor" | "ajustes";

const PESTANAS: { clave: Pestana; texto: string; icono: string; soloPC?: boolean }[] = [
  { clave: "inicio", texto: "Inicio", icono: "▲" },
  { clave: "historial", texto: "Historial", icono: "≡" },
  { clave: "planes", texto: "Planes", icono: "◫" },
  { clave: "gestor", texto: "Ejercicios", icono: "◉", soloPC: true },
  { clave: "ajustes", texto: "Ajustes", icono: "⚙︎" },
];

export function htmlNav(activa: Pestana): string {
  const botones = PESTANAS.map(
    (p) => `<button data-nav="${p.clave}" class="${p.clave === activa ? "on" : ""}${p.soloPC ? " solo-pc" : ""}"><span class="tab-ic">${p.icono}</span>${p.texto}</button>`
  ).join("");
  return `<nav class="tabs" aria-label="Navegación principal"><span class="brand solo-pc">Base</span>${botones}</nav>`;
}

/** Devuelve true si el toque era de navegación (y ya está gestionado). */
export function manejarNav(boton: HTMLElement, navegacion: Nav, activa: Pestana | null): boolean {
  const destino = boton.dataset["nav"] as Pestana | undefined;
  if (!destino) return false;
  if (destino === activa) return true;
  switch (destino) {
    case "inicio": navegacion.aInicio(); break;
    case "historial": navegacion.aHistorial(); break;
    case "planes": navegacion.aPlanes(); break;
    case "gestor": navegacion.aGestor(); break;
    case "ajustes": navegacion.aAjustes(); break;
  }
  return true;
}
