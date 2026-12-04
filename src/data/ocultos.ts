/**
 * EJERCICIOS OCULTOS: los que no quieres que salgan nunca al generar
 * entrenamientos (no se borran: siguen en el Gestor y se pueden recuperar).
 *
 * Son PERSONALES (cada amigo los suyos): viven en el perfil del usuario, que
 * se sincroniza con su cuenta. Aquí se guarda además una copia local para que
 * el catálogo de generación (que se lee de forma síncrona) pueda filtrarlos.
 */
const CLAVE = "base.ejercicios_ocultos";

export function leerOcultos(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as unknown;
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function fijarOcultos(ids: Iterable<string>): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify([...new Set(ids)]));
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}
