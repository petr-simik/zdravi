// Offline režim. Seznam souborů a verzi doplní při sestavení vite.config.ts.
const VERSION = '__VERSION__';
const FILES = ['__FILES__'];
const CACHE = 'zdravi-' + VERSION;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  // Uloží se celé sestavení najednou, nebo nic. Stará verze zatím běží dál ze své mezipaměti.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('zdravi-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  // Nejdřív mezipaměť, ať aplikace naběhne hned i na slabém signálu v posilovně. Nová verze se stáhne
  // na pozadí jako nový service worker a aplikace ji nabídne tlačítkem.
  const root = req.mode === 'navigate' || req.url === self.registration.scope;
  e.respondWith(caches.open(CACHE).then((c) => c.match(root ? './' : req)).then((hit) => hit || fetch(req)));
});
