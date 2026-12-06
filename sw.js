// HerpWatch service worker: offline-first app shell, network for data.
const CACHE = 'hw-shell-v26';
const GEO = 'hw-geo-v1';   // map outlines (data/geo/*.topo.json), cached the first time a pack needs them; bump when the outlines change
const CORE = ['app.html', 'app.js', 'common.js', 'config.js', 'data/packs.js', 'data/seed.js'];   // the app can't start without these
const SHELL = [...CORE, './', 'index.html', 'admin.html', 'style.css', 'assets/fonts/inter-latin-var.woff2', 'assets/fonts/inter-latin-ext-var.woff2', 'manifest.json', 'assets/icon.svg', 'assets/icons.js', 'install.js', 'assets/hero-herp.svg', 'assets/icon-192.png', 'assets/icon-512.png', 'feedback.html', 'roadkill.html', 'roadkill-manifest.json', 'assets/icon-roadkill-192.png',
  'assets/hwmap.js', 'assets/gbif.js', 'data/geo/IN-AN.topo.json', 'data/geo/IN.topo.json', 'data/geo/world.topo.json',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js'];
const LIMITS = { 'hw-media': 1500, 'hw-tiles': 800 };   // entries; the oldest go first

// Each file is cached on its own. If a core file fails, the install fails and the previous version keeps working,
// instead of activating a half-empty cache.
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const res = await Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' }))));
    const failedCore = CORE.filter((u) => res[SHELL.indexOf(u)].status === 'rejected');
    if (failedCore.length) throw new Error('core files not cached: ' + failedCore.join(', '));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => (k.startsWith('hw-shell-') && k !== CACHE) || (k.startsWith('hw-geo-') && k !== GEO)).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });

async function trim(name) {
  const c = await caches.open(name), keys = await c.keys(), max = LIMITS[name];
  if (max && keys.length > max) await Promise.all(keys.slice(0, keys.length - max).map((k) => c.delete(k)));
}
/** cache-first for things that never change at a URL (photos, calls, map tiles); only good responses are kept */
function cacheFirst(e, name) {
  e.respondWith(caches.open(name).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => {
    if (r.ok || r.type === 'opaque') { c.put(e.request, r.clone()).then(() => trim(name)).catch(() => {}); }
    return r;
  })));
}
/** the app itself: try the network for ~3.5 s (so a new version arrives), then fall back to the cached copy (weak signal opens instantly from cache) */
/** map outlines: ~250 country files, so none are precached except IN-AN, IN and world (in the shell cache); each other one is
 *  kept the first time a pack's map needs it, and works offline from then on */
function geoFile(e) {
  e.respondWith((async () => {
    const c = await caches.open(GEO);
    const hit = (await c.match(e.request)) || (await caches.match(e.request));
    if (hit) return hit;
    const r = await fetch(e.request);
    if (r.ok) c.put(e.request, r.clone()).catch(() => {});
    return r;
  })());
}
function shell(e) {
  e.respondWith((async () => {
    const cached = await caches.match(e.request, { ignoreSearch: e.request.mode === 'navigate' });
    const net = fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; });
    if (!cached) return net.catch(() => caches.match('app.html'));
    const timeout = new Promise((ok) => setTimeout(() => ok(cached), 3500));
    return Promise.race([net.catch(() => cached), timeout]);
  })());
}
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.pathname.includes('/storage/v1/object/public/')) return cacheFirst(e, 'hw-media');   // species photos, calls, papers
  if (u.hostname.endsWith('supabase.co') || u.hostname.includes('razorpay') || u.hostname === 'api.gbif.org' || u.hostname === 'api.inaturalist.org') return;   // live data: always network (the app caches what it needs)
  if (u.hostname.endsWith('inaturalist-open-data.s3.amazonaws.com') || u.hostname === 'static.inaturalist.org') return cacheFirst(e, 'hw-media');
  if (u.hostname.includes('tile.openstreetmap.org') || u.hostname.includes('arcgisonline')) return cacheFirst(e, 'hw-tiles');   // only the website still uses tiles
  if (u.pathname.includes('/data/geo/') && u.pathname.endsWith('.topo.json') && u.origin === self.location.origin) return geoFile(e);
  shell(e);
});
