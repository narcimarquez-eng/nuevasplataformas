// Service Worker ligero para caché rápida y juego sin conexión (GitHub Pages / PWA).
const CACHE_NAME = 'nuevasplataformas-v1';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/icono-app.svg',
  './css/juego.css',
  './js/main.js',
  './js/catalogo-mundos.js',
  './js/generador-fases.js',
  './js/progreso.js',
  './js/fisica-jugador.js',
  './js/personaje-visual.js',
  './js/camara-tercera.js',
  './js/controles.js',
  './js/calidad.js',
  './js/sonido.js',
  './js/particulas.js',
  './js/fantasma-guia.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;

  const ruta = url.pathname;
  const esRecursoPesado = ruta.includes('/assets/') || ruta.includes('/vendor/');

  if (esRecursoPesado) {
    event.respondWith(
      caches.match(req).then(cached => cached || fetch(req).then(res => {
        if (res && res.status === 200) {
          const copia = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copia)).catch(() => {});
        }
        return res;
      }).catch(() => cached))
    );
    return;
  }

  event.respondWith(
    fetch(req).then(res => {
      if (res && res.status === 200) {
        const copia = res.clone();
        caches.open(CACHE_NAME).then(c => c.put(req, copia)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req).then(c => c || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))
  );
});
