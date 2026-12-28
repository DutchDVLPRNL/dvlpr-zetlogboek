// Verhoog VERSIE bij elke wijziging aan de app. Anders blijven bezoekers de oude versie zien.
const VERSIE = 'zetlogboek-6';
const FONTS = 'zetlogboek-fonts';
const BESTANDEN = [
  './', 'app.js', 'account.js', 'app.css', 'dvlpr-base.css', 'koffies.js', 'logic.js', 'opslag.js', 'manifest.webmanifest',
  'img/beeldmerk-oat.png', 'img/icon-192.png', 'img/frontend.jpg', 'img/source.jpg', 'img/legacy.jpg',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSIE);
    await cache.addAll(BESTANDEN.map((b) => new Request(b, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const naam of await caches.keys()) {
      if (naam.startsWith('zetlogboek-') && naam !== VERSIE && naam !== FONTS) await caches.delete(naam);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith((async () => {
      const cache = await caches.open(FONTS);
      const bewaard = await cache.match(request);
      if (bewaard) return bewaard;
      const antwoord = await fetch(request);
      if (antwoord.ok || antwoord.type === 'opaque') await cache.put(request, antwoord.clone());
      return antwoord;
    })());
  } else if (url.origin === location.origin) {
    e.respondWith((async () => {
      const cache = await caches.open(VERSIE);
      const doel = request.mode === 'navigate' ? './' : request;
      return (await cache.match(doel, { ignoreSearch: true })) || fetch(request);
    })());
  }
});
