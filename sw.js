// Bump the revision when any precached asset changes.
const prefix = 'cut-daily-shell-';
const revision = prefix + '10';
const shell = ['./', './index.html', './style.css', './app.mjs', './model.mjs', './challenge.mjs', './partner.mjs', './foods.mjs',
  './manifest.webmanifest', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];
const scope = new URL(self.registration.scope);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(revision).then(cache =>
    cache.addAll(shell.map(path => new Request(new URL(path, scope), { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== revision).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = './' + url.pathname.slice(scope.pathname.length);
  if (!shell.includes(path)) return;
  const asset = new URL(path, scope);
  event.respondWith(caches.open(revision).then(async cache => (await cache.match(asset)) ?? fetch(event.request)));
});

