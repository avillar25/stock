// Stock · caché para abrir la web sin conexión
const C = 'stock-__VERSION__';
const CORE = ['./', 'index.html', 'colecciones.json', 'version.js', 'firebase-config.js', 'store.js', 'manifest.webmanifest', 'icon-192.png', 'icons/lego.svg', 'icons/dbz.svg', 'icons/cromos.svg', 'icons/minifig.svg', 'icons/udm.svg', 'pdfimport.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('stock-') && k !== C && k !== 'stock-img').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname === 'images.brickset.com') {   // fotos de sets: primero la caché
    e.respondWith(caches.open('stock-img').then(c => c.match(e.request).then(r => r || fetch(e.request).then(n => { if (n.ok || n.type === 'opaque') c.put(e.request, n.clone()); return n; }))));
    return;
  }
  if (u.origin !== location.origin) return;
  if ((u.pathname.includes('/udm/') || u.pathname.includes('/covers/')) && u.pathname.endsWith('.jpg')) { e.respondWith(caches.open('stock-img').then(c => c.match(e.request).then(r => r || fetch(e.request).then(n => { if (n.ok) c.put(e.request, n.clone()); return n; })))); return; }
  e.respondWith(fetch(e.request).then(n => { if (n.ok) caches.open(C).then(c => c.put(e.request, n.clone())); return n; }).catch(() => caches.match(e.request)));
});
