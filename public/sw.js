// Keeps a copy of the app and the last feed on the phone, so AI Radar still opens on bad or no signal.
// Always tries the network first; the saved copy is only used if that fails or takes too long.
const CACHE = 'ai-radar-v1';
const SHELL = ['./', 'styles.css', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'digest.json'];
const SLOW_MS = 6000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const url = new URL(e.request.url);
  url.search = ''; // digest.json?t=123 and digest.json are the same file
  const network = fetch(e.request.url, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await (await caches.open(CACHE)).put(url.href, res.clone());
    return res;
  });
  e.waitUntil(network.catch(() => {}));
  e.respondWith(
    (async () => {
      const saved = await (await caches.open(CACHE)).match(url.href);
      if (!saved) return network;
      const slow = new Promise((r) => setTimeout(r, SLOW_MS, saved));
      return Promise.race([network.then((res) => (res.ok ? res : saved)), slow]).catch(() => saved);
    })(),
  );
});
