// Service Worker — Devocionario Pasionista (100% offline-first)
const CACHE_NAME = 'devocionario-pasionista-v1.0.6';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/app.js',
  './icons/signum.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './contenido/catalogo.json',
  './contenido/citas-san-pablo.json',
  './contenido/signo-pasionista.json',
  './contenido/reloj-pasion.json',
  './contenido/cinco-llagas.json',
  './contenido/siete-dolores.json',
  './contenido/viacrucis.json',
  './contenido/grados-pasion.json',
  './contenido/siete-palabras.json',
  './contenido/letanias-pasion.json',
  './contenido/letanias-dolorosa.json',
  './contenido/soneto-no-me-mueve.json',
  './imagenes/viacrucis/estacion-01.webp',
  './imagenes/viacrucis/estacion-02.webp',
  './imagenes/viacrucis/estacion-03.webp',
  './imagenes/viacrucis/estacion-04.webp',
  './imagenes/viacrucis/estacion-05.webp',
  './imagenes/viacrucis/estacion-06.webp',
  './imagenes/viacrucis/estacion-07.webp',
  './imagenes/viacrucis/estacion-08.webp',
  './imagenes/viacrucis/estacion-09.webp',
  './imagenes/viacrucis/estacion-10.webp',
  './imagenes/viacrucis/estacion-11.webp',
  './imagenes/viacrucis/estacion-12.webp',
  './imagenes/viacrucis/estacion-13.webp',
  './imagenes/viacrucis/estacion-14.webp'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html'));
    })
  );
});
