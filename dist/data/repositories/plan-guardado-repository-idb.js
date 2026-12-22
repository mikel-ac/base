import { almacen, pedir } from "../datasources/indexeddb.js";
export class PlanGuardadoRepositoryIdb {
    db;
    constructor(db) {
        this.db = db;
    }
    async guardar(p) {
        await pedir(almacen(this.db, "planes", "readwrite").put(p));
    }
    async listarPorUsuario(usuarioId) {
        return (await this.listarTodos(usuarioId)).filter((p) => !p.borrado);
    }
    async listarTodos(usuarioId) {
        const indice = almacen(this.db, "planes", "readonly").index("porUsuario");
        const planes = await pedir(indice.getAll(usuarioId));
        return planes.sort((a, b) => a.creadoEn - b.creadoEn);
    }
    async eliminar(id) {
        const p = await pedir(almacen(this.db, "planes", "readonly").get(id));
        if (p)
            await this.guardar({ ...p, borrado: true, actualizadoEn: Date.now() });
    }
}
