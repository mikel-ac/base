import type { Ctx, Nav } from "./main.js";
export declare function montarInicio(ctx: Ctx, nav: Nav): () => void;
/** Olvida lo elegido "para hoy" (tras cambiar el habitual en Ajustes). */
export declare function reiniciarHoy(): void;
