import type { Sesion } from "../../domain/entities/sesion.js";
import type { Usuario } from "../../domain/entities/usuario.js";
import type { PlanGuardado } from "../../domain/entities/plan-guardado.js";
import type { SesionRepository } from "../../domain/repositories/sesion-repository.js";
import type { UsuarioRepository } from "../../domain/repositories/usuario-repository.js";
import type { PlanGuardadoRepository } from "../../domain/repositories/plan-guardado-repository.js";
import { exportarTextos, importarTextos, aplicarParche, type ParcheCatalogo } from "../overrides.js";
import { cambiosDeParche, fusionarPlanes, type ParchePlanes } from "../../domain/usecases/fusionar-planes.js";
import { fijarOcultos } from "../ocultos.js";
import { obtenerFirebase, type User } from "./firebase-sdk.js";

/**
 * SERVICIO DE SINCRONIZACIÓN (enfoque híbrido, gratis y sin tarjeta).
 *
 * IndexedDB sigue siendo la FUENTE DE VERDAD local: la app funciona igual sin
 * cuenta y sin conexión. Cuando hay sesión iniciada, este servicio:
 *
 *  - DATOS PERSONALES (por usuario), en usuarios/{uid}:
 *      · perfil        → doc usuarios/{uid}          (last-write-wins por ts)
 *      · sesiones      → usuarios/{uid}/sesiones/{id} (solo-añadir: unión por id)
 *      · planes        → usuarios/{uid}/planes/{id}   (last-write-wins por id)
 *    Se sincronizan entre TODOS los dispositivos del mismo usuario.
 *
 *  - CATÁLOGO COMPARTIDO (común a todos), en catalogo/estado:
 *      · overrides + añadidos + borrados (lo que edita el Gestor).
 *    Lo LEEN todos; lo ESCRIBE solo el dueño (regla por UID en Firestore).
 *
 * Los VÍDEOS NO van aquí (Storage exige plan con tarjeta): se sirven por URL
 * desde la carpeta media/ de la web (campo urlMedia del ejercicio).
 *
 * Estrategia de fusión pensada para uso personal/familiar, sin conflictos
 * complejos: el historial es casi solo-añadir, y el perfil/planes con un
 * "gana el más reciente" es suficiente a esta escala.
 */

export type EstadoSync = "desconectado" | "sincronizando" | "sincronizado" | "sin_conexion" | "error";

export interface SyncDeps {
  usuarios: UsuarioRepository;
  sesiones: SesionRepository;
  planes: PlanGuardadoRepository;
  /** Se llama tras traer datos de la nube, para que la UI se refresque. */
  alCambiarDatos?: () => void;
}

export class SyncService {
  private uid: string | null = null;
  private user: User | null = null;
  private estado: EstadoSync = "desconectado";
  private escuchas = new Set<(e: EstadoSync) => void>();
  private ultimaSync: number | null = null;
  /** ¿Dueña del catálogo común? null = aún no se sabe. */
  private dueno: boolean | null = null;

  constructor(private readonly deps: SyncDeps) {}

  // -------- estado observable (para el bloque de Ajustes) --------
  suscribirEstado(cb: (e: EstadoSync) => void): () => void {
    this.escuchas.add(cb);
    cb(this.estado);
    return () => this.escuchas.delete(cb);
  }
  private fijarEstado(e: EstadoSync): void {
    this.estado = e;
    for (const cb of this.escuchas) cb(e);
  }
  obtenerEstado(): EstadoSync {
    return this.estado;
  }
  obtenerUltimaSync(): number | null {
    return this.ultimaSync;
  }
  obtenerUsuario(): User | null {
    return this.user;
  }

  /**
   * Fija el usuario autenticado (o null al cerrar sesión) y dispara la
   * sincronización inicial. Lo llama el observador de auth de la app.
   */
  async fijarUsuario(user: User | null): Promise<void> {
    this.user = user;
    this.uid = user?.uid ?? null;
    this.dueno = null;
    if (!user) {
      this.fijarEstado("desconectado");
      return;
    }
    await this.sincronizar();
  }

  /** Sincronización completa: sube lo local y baja lo remoto (fusionando). */
  async sincronizar(): Promise<void> {
    if (!this.uid) return;
    if (!navigator.onLine) {
      this.fijarEstado("sin_conexion");
      return;
    }
    this.fijarEstado("sincronizando");
    try {
      const usuarioLocal = await this.deps.usuarios.obtenerActivo();
      await this.sincronizarPerfil(usuarioLocal);
      await this.sincronizarSesiones(usuarioLocal.id);
      await this.sincronizarPlanes(usuarioLocal.id);
      await this.sincronizarCatalogo();
      this.ultimaSync = Date.now();
      this.fijarEstado("sincronizado");
      this.deps.alCambiarDatos?.();
    } catch (e) {
      // Sin conexión o reglas: quedamos en local, sin drama.
      this.fijarEstado(navigator.onLine ? "error" : "sin_conexion");
      // eslint-disable-next-line no-console
      console.warn("Sync:", e instanceof Error ? e.message : e);
    }
  }

  // ------------------------------------------------------------------
  // PERFIL: last-write-wins por marca de tiempo `actualizadoEn`.
  // ------------------------------------------------------------------
  private async sincronizarPerfil(local: Usuario): Promise<void> {
    const { db, dbApi } = await obtenerFirebase();
    const ref = dbApi.doc(db, "usuarios", this.uid!);
    const snap = await dbApi.getDoc(ref);

    const localTs = (local as Usuario & { actualizadoEn?: number }).actualizadoEn ?? local.creadoEn;

    if (snap.exists()) {
      const remoto = snap.data() as Partial<Usuario> & { actualizadoEn?: number };
      const remotoTs = remoto.actualizadoEn ?? 0;
      if (remotoTs > localTs) {
        // Gana la nube: aplicamos su perfil sobre el local (conservando el id
        // local, que es la clave en IndexedDB de este dispositivo).
        const fusion: Usuario = {
          ...local,
          nombre: remoto.nombre ?? local.nombre,
          nivel: remoto.nivel ?? local.nivel,
          objetivoSemanal: remoto.objetivoSemanal ?? local.objetivoSemanal,
          molestiasPermanentes: remoto.molestiasPermanentes ?? local.molestiasPermanentes,
          materialPorDefecto: remoto.materialPorDefecto ?? local.materialPorDefecto,
          onboardingHecho: remoto.onboardingHecho ?? local.onboardingHecho,
          ...(remoto.habitual ? { habitual: remoto.habitual } : {}),
          ...(Array.isArray(remoto.ocultos) ? { ocultos: remoto.ocultos } : {}),
        };
        if (Array.isArray(remoto.ocultos)) fijarOcultos(remoto.ocultos);
        (fusion as Usuario & { actualizadoEn?: number }).actualizadoEn = remotoTs;
        await this.deps.usuarios.guardar(fusion, true);
        return;
      }
    }
    // Gana lo local (o no existía en la nube): subimos.
    await dbApi.setDoc(ref, {
      nombre: local.nombre,
      nivel: local.nivel,
      objetivoSemanal: local.objetivoSemanal,
      molestiasPermanentes: local.molestiasPermanentes,
      materialPorDefecto: local.materialPorDefecto,
      onboardingHecho: local.onboardingHecho,
      ...(local.habitual ? { habitual: local.habitual } : {}),
      ...(local.ocultos ? { ocultos: local.ocultos } : {}),
      actualizadoEn: localTs,
    });
  }

  // ------------------------------------------------------------------
  // SESIONES (historial): unión por id. Solo-añadir en la práctica.
  // ------------------------------------------------------------------
  private async sincronizarSesiones(usuarioId: string): Promise<void> {
    const { db, dbApi } = await obtenerFirebase();
    const col = dbApi.collection(db, "usuarios", this.uid!, "sesiones");
    const snap = await dbApi.getDocs(col);

    const remotasPorId = new Map<string, Sesion>();
    for (const d of snap.docs) remotasPorId.set(d.id, d.data() as unknown as Sesion);

    const locales = await this.deps.sesiones.listarPorUsuario(usuarioId);
    const localesPorId = new Map(locales.map((s) => [s.id, s]));

    // Bajar: las que están en la nube pero no en local.
    for (const [id, s] of remotasPorId) {
      if (!localesPorId.has(id)) {
        await this.deps.sesiones.guardar({ ...s, usuarioId });
      }
    }
    // Subir: las locales que no están en la nube (por lotes).
    const porSubir = locales.filter((s) => !remotasPorId.has(s.id));
    if (porSubir.length > 0) {
      const batch = dbApi.writeBatch(db);
      for (const s of porSubir) {
        const ref = dbApi.doc(db, "usuarios", this.uid!, "sesiones", s.id);
        batch.set(ref, this.aPlano(s));
      }
      await batch.commit();
    }
  }

  // ------------------------------------------------------------------
  // PLANES (config + a medida): last-write-wins por id.
  // ------------------------------------------------------------------
  private async sincronizarPlanes(usuarioId: string): Promise<void> {
    const { db, dbApi } = await obtenerFirebase();
    const col = dbApi.collection(db, "usuarios", this.uid!, "planes");
    const snap = await dbApi.getDocs(col);

    const remotos = snap.docs.map((d) => ({ ...(d.data() as unknown as PlanGuardado), id: d.id }));
    const primera = fusionarPlanes(await this.deps.planes.listarTodos(usuarioId), remotos);
    for (const p of primera.bajar) await this.deps.planes.guardar({ ...p, usuarioId });

    // Planes preparados fuera de la app: solo para la cuenta dueña.
    if (await this.comprobarDueno()) {
      const parche = await this.leerParchePlanes();
      if (parche) {
        const actuales = await this.deps.planes.listarTodos(usuarioId);
        for (const p of cambiosDeParche(actuales, parche, usuarioId, Date.now())) await this.deps.planes.guardar(p);
      }
    }

    const { subir } = fusionarPlanes(await this.deps.planes.listarTodos(usuarioId), remotos);
    if (subir.length > 0) {
      const batch = dbApi.writeBatch(db);
      for (const p of subir) batch.set(dbApi.doc(db, "usuarios", this.uid!, "planes", p.id), this.aPlano(p));
      await batch.commit();
    }
  }

  private async leerParchePlanes(): Promise<ParchePlanes | null> {
    try {
      const r = await fetch("planes-parche.json", { cache: "no-store" });
      return r.ok ? ((await r.json()) as ParchePlanes) : null;
    } catch {
      return null;
    }
  }

  // ------------------------------------------------------------------
  // CATÁLOGO COMPARTIDO: doc único catalogo/estado. Todos leen; escribe
  // solo el dueño. Si la escritura falla por permisos, seguimos con lo
  // remoto (los no-dueños simplemente descargan y aplican).
  // ------------------------------------------------------------------
  /**
   * ¿Es esta cuenta la DUEÑA del catálogo común? Solo la dueña puede
   * escribirlo (regla de Firestore). Se averigua con una escritura vacía
   * (merge sin campos: no cambia nada): si las reglas la aceptan, es la dueña.
   * Se recuerda por cuenta en este dispositivo.
   */
  async comprobarDueno(): Promise<boolean | null> {
    if (!this.uid) return null;
    const clave = `base.dueno.${this.uid}`;
    const guardado = localStorage.getItem(clave);
    if (guardado === "1" || guardado === "0") {
      this.dueno = guardado === "1";
      return this.dueno;
    }
    try {
      const { db, dbApi } = await obtenerFirebase();
      await dbApi.setDoc(dbApi.doc(db, "catalogo", "estado"), {}, { merge: true });
      this.dueno = true;
    } catch (e) {
      const codigo = (e as { code?: string })?.code ?? "";
      // Solo un "sin permiso" claro dice que no eres la dueña; otro error
      // (sin red…) no se recuerda, para volver a probar.
      if (!/permission/i.test(codigo)) return null;
      this.dueno = false;
    }
    try { localStorage.setItem(clave, this.dueno ? "1" : "0"); } catch { /* nada */ }
    return this.dueno;
  }

  /** Olvida lo comprobado y vuelve a mirar si eres la dueña del catálogo. */
  async recomprobarDueno(): Promise<boolean | null> {
    if (this.uid) try { localStorage.removeItem(`base.dueno.${this.uid}`); } catch { /* nada */ }
    this.dueno = null;
    return this.comprobarDueno();
  }

  /** null = aún no se sabe; true/false = dueña o no del catálogo común. */
  esDuenoCatalogo(): boolean | null {
    return this.dueno;
  }

  /** true si hay sesión iniciada y NO eres la dueña del catálogo (solo lectura). */
  catalogoSoloLectura(): boolean {
    return !!this.uid && this.dueno === false;
  }

  private async sincronizarCatalogo(): Promise<void> {
    const { db, dbApi } = await obtenerFirebase();
    const ref = dbApi.doc(db, "catalogo", "estado");
    const esDueno = await this.comprobarDueno();
    const snap = await dbApi.getDoc(ref);
    const localTs = this.leerTsCatalogoLocal();

    // Si no eres la dueña, el catálogo común SIEMPRE manda: así nunca te
    // quedas descolgada de sus actualizaciones por un retoque local.
    // (Si no se pudo saber, se sigue como siempre: gana lo más reciente.)
    if (esDueno === false && snap.exists()) {
      const remoto = snap.data() as { overrides?: unknown; anadidos?: unknown; borrados?: unknown; coloresGoma?: unknown; actualizadoEn?: number };
      importarTextos({ overrides: remoto.overrides, anadidos: remoto.anadidos, borrados: remoto.borrados, coloresGoma: remoto.coloresGoma });
      this.guardarTsCatalogoLocal(remoto.actualizadoEn ?? 0);
      return;
    }

    if (snap.exists()) {
      const remoto = snap.data() as {
        overrides?: unknown;
        anadidos?: unknown;
        borrados?: unknown;
        coloresGoma?: unknown;
        actualizadoEn?: number;
      };
      const remotoTs = remoto.actualizadoEn ?? 0;
      if (remotoTs >= localTs) {
        // La nube manda: aplicamos el catálogo compartido sobre este dispositivo.
        importarTextos({
          overrides: remoto.overrides,
          anadidos: remoto.anadidos,
          borrados: remoto.borrados,
          coloresGoma: remoto.coloresGoma,
          parches: (remoto as { parches?: unknown }).parches,
        });
        this.guardarTsCatalogoLocal(remotoTs);
        // Si hay parches nuevos del repo, se aplican y se sube el resultado.
        if (!(esDueno && (await this.aplicarParchesPendientes()))) return;
      }
    }
    // Parches del repo pendientes (si ya se aplicaron arriba, no hace nada).
    if (esDueno) await this.aplicarParchesPendientes();
    // Lo local es más nuevo (o no había remoto): intentamos subir. Solo el
    // dueño tiene permiso; si falla, no pasa nada (quedamos con lo local).
    // Subimos el sello REAL de la última edición local (no la hora de ahora),
    // para que "quién es más nuevo" refleje quién editó más tarde, no quién
    // sincronizó más tarde. Si por lo que sea no hay sello, usamos ahora.
    const tsAhora = this.leerTsCatalogoLocal();
    const selloSubida = tsAhora > 0 ? tsAhora : Date.now();
    const local = exportarTextos();
    try {
      await dbApi.setDoc(ref, {
        overrides: local.overrides,
        anadidos: local.anadidos,
        borrados: local.borrados,
        coloresGoma: local.coloresGoma ?? null,
        parches: local.parches,
        actualizadoEn: selloSubida,
      });
      this.guardarTsCatalogoLocal(selloSubida);
    } catch {
      /* sin permiso de escritura del catálogo: normal si no eres el dueño */
    }
  }

  /**
   * Lee catalogo-parches.json de la web y aplica los que falten.
   * Devuelve true si aplicó alguno (entonces hay que subir el catálogo).
   */
  private async aplicarParchesPendientes(): Promise<boolean> {
    try {
      const r = await fetch("catalogo-parches.json", { cache: "no-store" });
      if (!r.ok) return false;
      const d = (await r.json()) as { parches?: ParcheCatalogo[] };
      let alguno = false;
      for (const p of d.parches ?? []) if (aplicarParche(p)) alguno = true;
      return alguno;
    } catch {
      return false;
    }
  }

  /** Marca de tiempo local del catálogo, para decidir quién gana. */
  private leerTsCatalogoLocal(): number {
    const v = Number(localStorage.getItem("base.catalogo_ts") ?? "0");
    return Number.isFinite(v) ? v : 0;
  }
  private guardarTsCatalogoLocal(ts: number): void {
    try {
      localStorage.setItem("base.catalogo_ts", String(ts));
    } catch {
      /* nada */
    }
  }

  /** Serializa una entidad a objeto plano JSON-safe (quita undefined). */
  private aPlano<T>(obj: T): Record<string, unknown> {
    return JSON.parse(JSON.stringify(obj)) as Record<string, unknown>;
  }
}
