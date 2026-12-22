import type { PlanGuardado } from "../entities/plan-guardado.js";
/** Contrato de acceso a los planes guardados. */
export interface PlanGuardadoRepository {
    guardar(p: PlanGuardado): Promise<void>;
    listarPorUsuario(usuarioId: string): Promise<PlanGuardado[]>;
    /** Incluye los borrados (solo para sincronizar). */
    listarTodos(usuarioId: string): Promise<PlanGuardado[]>;
    /** Lo marca como borrado. */
    eliminar(id: string): Promise<void>;
}
