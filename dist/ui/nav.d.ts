import type { Nav } from "./main.js";
/**
 * NAVEGACIÓN: barra inferior en el móvil y menú lateral en escritorio (CSS).
 * En escritorio hay una entrada más, "Ejercicios", que lleva al Gestor.
 * La pestaña activa se marca con color (oliva/acento) y el icono elevado.
 * Sin indicadores deslizantes: nada se superpone a nada (decisión de diseño).
 */
export type Pestana = "inicio" | "historial" | "planes" | "gestor" | "ajustes";
export declare function htmlNav(activa: Pestana): string;
/** Devuelve true si el toque era de navegación (y ya está gestionado). */
export declare function manejarNav(boton: HTMLElement, navegacion: Nav, activa: Pestana | null): boolean;
