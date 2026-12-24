/* Service worker de Base.
   Sube el número de APP_CACHE en cada despliegue (base-v40, base-v41…) y,
   a la vez, VERSION_APP en src/ui/version.ts: es el número que se ve en
   Ajustes para comprobar que el móvil tiene la última versión.

   ESTRATEGIA (desde v40):
   - Código, estilos e iconos: PRIMERO LA RED. Con conexión siempre llega la
     última versión publicada; la copia guardada solo se usa sin conexión.
     (Antes se servía primero la copia guardada y la nueva llegaba "a la
     siguiente", a veces a medias: por eso costaba ver las actualizaciones.)
     Además se pide revalidando (cache: "no-cache"), saltándose los 10 min de
     caché del navegador que pone GitHub Pages.
   - Vídeos e imágenes de ./media/: caché PERSISTENTE (MEDIA_CACHE), primero
     la copia guardada. No cambian con el código y pesan mucho. La lista
     previa los descarga enteros en segundo plano; luego el <video> pide
     trozos (Range) y se le sirven desde la copia guardada. */
const APP_CACHE = "base-v56";
const MEDIA_CACHE = "base-media";
const CORE = [
  "./", "./index.html", "./styles.css", "./manifest.webmanifest",
  "./dist/ui/main.js", "./plan/",
  "./icons/icon-192.png", "./icons/icon-512.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(APP_CACHE)
      .then((c) => Promise.all(CORE.map((u) => fetch(u, { cache: "no-cache" }).then((r) => r.ok && c.put(u, r)).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(
        ks.filter((k) => k !== APP_CACHE && k !== MEDIA_CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;

  // Todo lo que no sea de nuestro propio origen va directo a la red:
  // el SDK de Firebase, Auth (Google) y Firestore. Interceptarlos rompería
  // el login y la sincronización.
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const esMedia = url.pathname.includes("/media/");

  // Peticiones parciales (Range) de <video>. Si el vídeo ya está guardado
  // entero en el móvil, se contesta desde ahí recortando el trozo pedido
  // (respuesta 206); si no, va a la red tal cual.
  if (req.headers.has("range")) {
    if (!esMedia) return;
    e.respondWith(
      caches.open(MEDIA_CACHE)
        .then((c) => c.match(url.href))
        .then((hit) => (hit ? trozo(hit, req.headers.get("range")) : fetch(req)))
        .catch(() => fetch(req))
    );
    return;
  }

  if (esMedia) {
    // Medios: primero la copia guardada; si no está, red y se guarda.
    e.respondWith(
      caches.open(MEDIA_CACHE).then((c) =>
        c.match(req).then((hit) => hit || fetch(req).then((res) => {
          if (res && res.status === 200) c.put(req, res.clone()).catch(() => {});
          return res;
        }))
      )
    );
    return;
  }

  // Código: primero la red (revalidando), copia guardada solo sin conexión.
  e.respondWith(
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        if (res && res.status === 200) {
          const cp = res.clone();
          caches.open(APP_CACHE).then((c) => c.put(req, cp)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => {
          if (hit) return hit;
          if (req.mode === "navigate" && url.pathname.endsWith("/plan/")) return caches.match("./plan/");
          if (req.mode === "navigate") return caches.match("./index.html");
          return Response.error();
        })
      )
  );
});

/** Respuesta 206 con el trozo pedido de un vídeo guardado entero. */
async function trozo(completa, rango) {
  const blob = await completa.blob();
  const m = /bytes=(\d*)-(\d*)/.exec(rango || "");
  const total = blob.size;
  let ini = m && m[1] ? parseInt(m[1], 10) : 0;
  let fin = m && m[2] ? parseInt(m[2], 10) : total - 1;
  if (m && !m[1] && m[2]) { ini = Math.max(0, total - parseInt(m[2], 10)); fin = total - 1; }
  fin = Math.min(fin, total - 1);
  if (ini > fin || ini >= total) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
  }
  return new Response(blob.slice(ini, fin + 1), {
    status: 206,
    headers: {
      "Content-Type": completa.headers.get("Content-Type") || "video/mp4",
      "Content-Range": `bytes ${ini}-${fin}/${total}`,
      "Content-Length": String(fin - ini + 1),
      "Accept-Ranges": "bytes",
    },
  });
}
