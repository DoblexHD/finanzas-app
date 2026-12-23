// Guarda la página en el teléfono: con internet usa siempre la más nueva; sin internet, la última guardada.
// Los gastos no pasan por acá: esos van en la cola de nube.js.
const CAJA = 'finanzas-1';
const PAGINA = ['./', 'estilo.css', 'calculos.js', 'ejemplo.js', 'nube.js', 'app.js', 'manifest.json', 'icono-180.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(CAJA).then(c => c.addAll(PAGINA.map(p => new Request(p, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const { hostname, origin } = new URL(e.request.url);
  if (e.request.method !== 'GET' || (origin !== location.origin && !/^fonts\.(googleapis|gstatic)\.com$/.test(hostname))) return;
  // no-cache: pregunta siempre si hay versión nueva, para no mezclar archivos viejos con nuevos al actualizar.
  e.respondWith((origin === location.origin ? fetch(e.request.url, { cache: 'no-cache' }) : fetch(e.request)).then(r => {
    if (r.ok || r.type === 'opaque') { const copia = r.clone(); e.waitUntil(caches.open(CAJA).then(c => c.put(e.request, copia))); }
    return r;
  }).catch(async () => await caches.match(e.request, { ignoreSearch: true }) || Response.error()));
});
