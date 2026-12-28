/* Service worker: app offline beschikbaar.
 *
 * - Pagina (navigatie): eerst netwerk, anders de bewaarde versie → updates komen meteen door.
 * - Bestanden in assets/ (met hash in de naam): uit de cache, anders ophalen en bewaren.
 * - Overige bestanden van de app zelf: cache, op de achtergrond vernieuwen.
 * - Verzoeken naar andere domeinen (Supabase) worden nooit gecachet.
 */
const CACHE = 'vink-v1';
const BASIS = ['./', './index.html', './manifest.webmanifest', './iconen/icoon-192.png', './favicon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASIS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((namen) => Promise.all(namen.filter((n) => n.startsWith('vink-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      // no-cache: niet de kopie die de browser zelf nog even bewaart.
      fetch(req.url, { cache: 'no-cache' })
        .then((res) => {
          const kopie = res.clone();
          if (res.ok) caches.open(CACHE).then((c) => c.put('./index.html', kopie));
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreVary: true })),
    );
    return;
  }

  if (url.searchParams.has('controle')) return; // versiecontrole: altijd van het net

  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(req, { ignoreVary: true }).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const kopie = res.clone();
            caches.open(CACHE).then((c) => c.put(req, kopie));
            return res;
          }),
      ),
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreVary: true }).then((hit) => {
      const vers = fetch(req)
        .then((res) => {
          const kopie = res.clone();
          caches.open(CACHE).then((c) => c.put(req, kopie));
          return res;
        })
        .catch(() => hit);
      return hit || vers;
    }),
  );
});

// Bestanden die de pagina al laadde vóórdat deze service worker actief was.
self.addEventListener('message', (event) => {
  const { type, urls } = event.data || {};
  if (type !== 'bewaar' || !Array.isArray(urls)) return;
  const eigen = urls.filter((u) => typeof u === 'string' && new URL(u).origin === self.location.origin);
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(eigen)).catch(() => undefined));
});

