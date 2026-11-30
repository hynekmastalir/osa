/* Service worker pro Časovou osu: aplikace běží i bez internetu.
   Online se vždy bere čerstvá verze (a ukládá se), offline se použije uložená. Při změně seznamu souborů zvyš VERSION. */
const VERSION = 'osa-v9';
const PRECACHE = ['./', 'index.html', 'css/osa.css', 'fonts/fonts.css', 'fonts/eb-garamond-latin-400-normal.woff2', 'fonts/eb-garamond-latin-ext-400-normal.woff2', 'fonts/medievalsharp-latin-400-normal.woff2', 'fonts/medievalsharp-latin-ext-400-normal.woff2', 'js/osa.js', 'js/pwa.js', 'data/udalosti.json', 'data/sireni.json', 'data/svet.json', 'data/porovnani.json', 'data/osobnosti.json', 'data/svatky.json', 'js/mapa.js', 'js/kviz.js', 'js/porovnani.js', 'js/osobnosti.js', 'js/svatky.js', 'manifest.webmanifest',
  'img/valec.svg', 'img/okraj-l.svg', 'img/okraj-r.svg', 'js/sdileni.js', 'js/nav.js', 'js/projekty.js', 'js/tutorial.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;                    // obrázky z cizích webů neukládáme
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    try {
      const r = await fetch(req, { cache: 'no-cache' });
      if (r.ok) c.put(req, r.clone());
      return r;
    } catch {
      return (await c.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await c.match('index.html') : Response.error());
    }
  })());
});
