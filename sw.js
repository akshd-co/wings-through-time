/* Lets the show run without the internet.
   App files: newest from the network, saved copy when offline. Media: saved copy first. */
const SHELL = 'wings-shell', MEDIA = 'wings-media';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'data/aircraft.json', 'data/media.json', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'fonts/b612-latin-400-normal.woff2', 'fonts/b612-latin-700-normal.woff2',
  'fonts/barlow-condensed-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2'];

self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'no-cache'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// iPads ask for video in pieces, and refuse a saved copy that ignores the request.
async function piece(res, range) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range), blob = await res.blob(), size = blob.size;
  if (!m) return new Response(blob, {headers: res.headers});
  const start = m[1] ? +m[1] : Math.max(0, size - +m[2]);
  const end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  if (start > end) return new Response(null, {status: 416, headers: {'Content-Range': `bytes */${size}`}});
  return new Response(blob.slice(start, end + 1), {status: 206, headers: {
    'Content-Type': res.headers.get('Content-Type') || 'video/mp4', 'Accept-Ranges': 'bytes',
    'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1)}});
}

async function fromMedia(req) {
  const cache = await caches.open(MEDIA), hit = await cache.match(req.url), range = req.headers.get('range');
  if (hit) return range ? piece(hit, range) : hit;
  const res = await fetch(req);
  if (res.status === 200 && !range) cache.put(req.url, res.clone()).catch(() => {});
  return res;
}
async function fromShell(req) {
  const cache = await caches.open(SHELL);
  // no-cache: always ask the website, so an update shows the next time the app opens
  try { const res = await fetch(new Request(req, {cache: 'no-cache'})); if (res.ok) cache.put(req, res.clone()).catch(() => {}); return res }
  catch { return (await cache.match(req, {ignoreSearch: true})) || (req.mode === 'navigate' && await cache.match('index.html')) || Response.error() }
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(url.pathname.includes('/media/') ? fromMedia(e.request) : fromShell(e.request));
});
