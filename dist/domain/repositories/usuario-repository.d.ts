import type { Usuario } from "../entities/usuario.js";
/**
 * Contrato de acceso a los perfiles. El dominio solo conoce esta interfaz;
 * quién la implementa (IndexedDB hoy, SQLite mañana) es cosa de la capa data.
 */
export interface UsuarioRepository {
    /**
     * Devuelve el perfil activo del dispositivo. Si no existe ninguno,
     * la implementación debe crear uno por defecto y devolverlo
     * (así la app siempre arranca sin pantalla de registro).
     */
    obtenerActivo(): Promise<Usuario>;
    /** Cambia el perfil activo (dispositivos compartidos). */
    establecerActivo(id: string): Promise<void>;
    /** Crea o actualiza (por id). */
    /**
     * Guarda el perfil y lo marca como modificado ahora (actualizadoEn), para
     * que la sincronización sepa que hay que subirlo. `conservarSello` lo usa
     * la propia sincronización al aplicar lo que baja de la nube.
     */
    guardar(u: Usuario, conservarSello?: boolean): Promise<void>;
    /** Todos los perfiles del dispositivo (para el selector). */
    listar(): Promise<Usuario[]>;
}
