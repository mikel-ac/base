import { uuid } from "../core/util.js";
import { esPendiente, resolverCodigo } from "../domain/usecases/codigo-plan.js";
import { Store } from "./store.js";
export class PlanesStore extends Store {
    repo;
    idsCatalogo;
    constructor(repo, 
    /** Ids del catálogo actual (para completar entrenamientos recibidos). */
    idsCatalogo = () => []) {
        super({ cargando: true, planes: [], error: null });
        this.repo = repo;
        this.idsCatalogo = idsCatalogo;
    }
    /**
     * Un entrenamiento recibido por enlace puede traer ejercicios que aquí aún
     * no estaban (el catálogo común llega al entrar con la cuenta). En cuanto
     * están, se enlazan solos.
     */
    async leer(usuarioId) {
        const planes = await this.repo.listarPorUsuario(usuarioId);
        const pendiente = (p) => !!p.fijo && [...p.fijo.calentamiento, ...p.fijo.principal].some((l) => esPendiente(l.ejercicioId));
        if (!planes.some(pendiente))
            return planes;
        const ids = this.idsCatalogo();
        const lineas = (l) => l.map((x) => ({ ...x, ejercicioId: resolverCodigo(x.ejercicioId, ids) }));
        return planes.map((p) => p.fijo && pendiente(p)
            ? { ...p, fijo: { ...p.fijo, calentamiento: lineas(p.fijo.calentamiento), principal: lineas(p.fijo.principal) } }
            : p);
    }
    async cargar(usuarioId) {
        this.fijar({ cargando: true, error: null });
        try {
            const planes = await this.leer(usuarioId);
            this.fijar({ cargando: false, planes });
        }
        catch (e) {
            this.fijar({ cargando: false, error: e instanceof Error ? e.message : "Error al cargar los planes." });
        }
    }
    /** Relee la lista sin pasar por "Cargando…" (tras sincronizar). */
    async refrescar(usuarioId) {
        this.fijar({ cargando: false, planes: await this.leer(usuarioId) });
    }
    /** Guarda la configuración actual con un nombre y refresca la lista. */
    async guardar(usuarioId, nombre, cfg) {
        const plan = {
            id: uuid(),
            usuarioId,
            nombre: nombre.trim() === "" ? "Mi plan" : nombre.trim(),
            cfg,
            creadoEn: Date.now(),
            actualizadoEn: Date.now(),
        };
        await this.repo.guardar(plan);
        await this.cargar(usuarioId);
    }
    /**
     * Crea o actualiza un ENTRENAMIENTO FIJO (diseñado a mano).
     * Si se pasa `id`, actualiza ese plan conservando su fecha de creación;
     * si no, crea uno nuevo. Refresca la lista al terminar.
     */
    async guardarFijo(usuarioId, nombre, fijo, id) {
        const existente = id ? this.obtener().planes.find((p) => p.id === id) : undefined;
        const plan = {
            id: id ?? uuid(),
            usuarioId,
            nombre: nombre.trim() === "" ? "Mi entrenamiento" : nombre.trim(),
            fijo,
            creadoEn: existente?.creadoEn ?? Date.now(),
            actualizadoEn: Date.now(),
        };
        await this.repo.guardar(plan);
        await this.cargar(usuarioId);
    }
    /** Busca un plan por id en el estado ya cargado (para editar/usar). */
    obtenerPlan(id) {
        return this.obtener().planes.find((p) => p.id === id);
    }
    async eliminar(usuarioId, planId) {
        await this.repo.eliminar(planId);
        await this.cargar(usuarioId);
    }
}
