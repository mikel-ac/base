import { exportarTextos, importarTextos, aplicarParche } from "../overrides.js";
import { cambiosDeParche, fusionarPlanes } from "../../domain/usecases/fusionar-planes.js";
import { fijarOcultos } from "../ocultos.js";
import { obtenerFirebase } from "./firebase-sdk.js";
export class SyncService {
    deps;
    uid = null;
    user = null;
    estado = "desconectado";
    escuchas = new Set();
    ultimaSync = null;
    /** ¿Dueña del catálogo común? null = aún no se sabe. */
    dueno = null;
    constructor(deps) {
        this.deps = deps;
    }
    // -------- estado observable (para el bloque de Ajustes) --------
    suscribirEstado(cb) {
        this.escuchas.add(cb);
        cb(this.estado);
        return () => this.escuchas.delete(cb);
    }
    fijarEstado(e) {
        this.estado = e;
        for (const cb of this.escuchas)
            cb(e);
    }
    obtenerEstado() {
        return this.estado;
    }
    obtenerUltimaSync() {
        return this.ultimaSync;
    }
    obtenerUsuario() {
        return this.user;
    }
    /**
     * Fija el usuario autenticado (o null al cerrar sesión) y dispara la
     * sincronización inicial. Lo llama el observador de auth de la app.
     */
    async fijarUsuario(user) {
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
    async sincronizar() {
        if (!this.uid)
            return;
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
        }
        catch (e) {
            // Sin conexión o reglas: quedamos en local, sin drama.
            this.fijarEstado(navigator.onLine ? "error" : "sin_conexion");
            // eslint-disable-next-line no-console
            console.warn("Sync:", e instanceof Error ? e.message : e);
        }
    }
    // ------------------------------------------------------------------
    // PERFIL: last-write-wins por marca de tiempo `actualizadoEn`.
    // ------------------------------------------------------------------
    async sincronizarPerfil(local) {
        const { db, dbApi } = await obtenerFirebase();
        const ref = dbApi.doc(db, "usuarios", this.uid);
        const snap = await dbApi.getDoc(ref);
        const localTs = local.actualizadoEn ?? local.creadoEn;
        if (snap.exists()) {
            const remoto = snap.data();
            const remotoTs = remoto.actualizadoEn ?? 0;
            if (remotoTs > localTs) {
                // Gana la nube: aplicamos su perfil sobre el local (conservando el id
                // local, que es la clave en IndexedDB de este dispositivo).
                const fusion = {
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
                if (Array.isArray(remoto.ocultos))
                    fijarOcultos(remoto.ocultos);
                fusion.actualizadoEn = remotoTs;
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
    async sincronizarSesiones(usuarioId) {
        const { db, dbApi } = await obtenerFirebase();
        const col = dbApi.collection(db, "usuarios", this.uid, "sesiones");
        const snap = await dbApi.getDocs(col);
        const remotasPorId = new Map();
        for (const d of snap.docs)
            remotasPorId.set(d.id, d.data());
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
                const ref = dbApi.doc(db, "usuarios", this.uid, "sesiones", s.id);
                batch.set(ref, this.aPlano(s));
            }
            await batch.commit();
        }
    }
    // ------------------------------------------------------------------
    // PLANES (config + a medida): last-write-wins por id.
    // ------------------------------------------------------------------
    async sincronizarPlanes(usuarioId) {
        const { db, dbApi } = await obtenerFirebase();
        const col = dbApi.collection(db, "usuarios", this.uid, "planes");
        const snap = await dbApi.getDocs(col);
        const remotos = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
        const primera = fusionarPlanes(await this.deps.planes.listarTodos(usuarioId), remotos);
        for (const p of primera.bajar)
            await this.deps.planes.guardar({ ...p, usuarioId });
        // Planes preparados fuera de la app: solo para la cuenta dueña.
        if (await this.comprobarDueno()) {
            const parche = await this.leerParchePlanes();
            if (parche) {
                const actuales = await this.deps.planes.listarTodos(usuarioId);
                for (const p of cambiosDeParche(actuales, parche, usuarioId, Date.now()))
                    await this.deps.planes.guardar(p);
            }
        }
        const { subir } = fusionarPlanes(await this.deps.planes.listarTodos(usuarioId), remotos);
        if (subir.length > 0) {
            const batch = dbApi.writeBatch(db);
            for (const p of subir)
                batch.set(dbApi.doc(db, "usuarios", this.uid, "planes", p.id), this.aPlano(p));
            await batch.commit();
        }
    }
    async leerParchePlanes() {
        try {
            const r = await fetch("planes-parche.json", { cache: "no-store" });
            return r.ok ? (await r.json()) : null;
        }
        catch {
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
    async comprobarDueno() {
        if (!this.uid)
            return null;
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
        }
        catch (e) {
            const codigo = e?.code ?? "";
            // Solo un "sin permiso" claro dice que no eres la dueña; otro error
            // (sin red…) no se recuerda, para volver a probar.
            if (!/permission/i.test(codigo))
                return null;
            this.dueno = false;
        }
        try {
            localStorage.setItem(clave, this.dueno ? "1" : "0");
        }
        catch { /* nada */ }
        return this.dueno;
    }
    /** Olvida lo comprobado y vuelve a mirar si eres la dueña del catálogo. */
    async recomprobarDueno() {
        if (this.uid)
            try {
                localStorage.removeItem(`base.dueno.${this.uid}`);
            }
            catch { /* nada */ }
        this.dueno = null;
        return this.comprobarDueno();
    }
    /** null = aún no se sabe; true/false = dueña o no del catálogo común. */
    esDuenoCatalogo() {
        return this.dueno;
    }
    /** true si hay sesión iniciada y NO eres la dueña del catálogo (solo lectura). */
    catalogoSoloLectura() {
        return !!this.uid && this.dueno === false;
    }
    async sincronizarCatalogo() {
        const { db, dbApi } = await obtenerFirebase();
        const ref = dbApi.doc(db, "catalogo", "estado");
        const esDueno = await this.comprobarDueno();
        const snap = await dbApi.getDoc(ref);
        const localTs = this.leerTsCatalogoLocal();
        // Si no eres la dueña, el catálogo común SIEMPRE manda: así nunca te
        // quedas descolgada de sus actualizaciones por un retoque local.
        // (Si no se pudo saber, se sigue como siempre: gana lo más reciente.)
        if (esDueno === false && snap.exists()) {
            const remoto = snap.data();
            importarTextos({ overrides: remoto.overrides, anadidos: remoto.anadidos, borrados: remoto.borrados, coloresGoma: remoto.coloresGoma });
            this.guardarTsCatalogoLocal(remoto.actualizadoEn ?? 0);
            return;
        }
        if (snap.exists()) {
            const remoto = snap.data();
            const remotoTs = remoto.actualizadoEn ?? 0;
            if (remotoTs >= localTs) {
                // La nube manda: aplicamos el catálogo compartido sobre este dispositivo.
                importarTextos({
                    overrides: remoto.overrides,
                    anadidos: remoto.anadidos,
                    borrados: remoto.borrados,
                    coloresGoma: remoto.coloresGoma,
                    parches: remoto.parches,
                });
                this.guardarTsCatalogoLocal(remotoTs);
                // Si hay parches nuevos del repo, se aplican y se sube el resultado.
                if (!(esDueno && (await this.aplicarParchesPendientes())))
                    return;
            }
        }
        // Parches del repo pendientes (si ya se aplicaron arriba, no hace nada).
        if (esDueno)
            await this.aplicarParchesPendientes();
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
        }
        catch {
            /* sin permiso de escritura del catálogo: normal si no eres el dueño */
        }
    }
    /**
     * Lee catalogo-parches.json de la web y aplica los que falten.
     * Devuelve true si aplicó alguno (entonces hay que subir el catálogo).
     */
    async aplicarParchesPendientes() {
        try {
            const r = await fetch("catalogo-parches.json", { cache: "no-store" });
            if (!r.ok)
                return false;
            const d = (await r.json());
            let alguno = false;
            for (const p of d.parches ?? [])
                if (aplicarParche(p))
                    alguno = true;
            return alguno;
        }
        catch {
            return false;
        }
    }
    /** Marca de tiempo local del catálogo, para decidir quién gana. */
    leerTsCatalogoLocal() {
        const v = Number(localStorage.getItem("base.catalogo_ts") ?? "0");
        return Number.isFinite(v) ? v : 0;
    }
    guardarTsCatalogoLocal(ts) {
        try {
            localStorage.setItem("base.catalogo_ts", String(ts));
        }
        catch {
            /* nada */
        }
    }
    /** Serializa una entidad a objeto plano JSON-safe (quita undefined). */
    aPlano(obj) {
        return JSON.parse(JSON.stringify(obj));
    }
}
