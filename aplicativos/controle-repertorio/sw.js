/* Controle de Repertório — service worker
 * Network-first: busca a versão nova na rede primeiro;
 * o cache é só reserva para uso offline.
 * (Antes era cache-first e segurava a página antiga para sempre.)
 */
const CACHE_NAME = 'controle-repertorio-v20270101i';
const OFFLINE_URLS = ['./index1.html', './index.html', './habilidades.json', './pdf.html', './abc.html'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(OFFLINE_URLS.map((url) => cache.add(url))))
      .catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Só cuida dos arquivos do próprio aplicativo; o resto vai direto à rede.
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME)
            .then((cache) => cache.put(request, copy))
            .catch(() => {});
        }
        return response;
      })
      .catch(() =>
        caches.match(request, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          if (request.mode === 'navigate') {
            return caches.match('./index1.html', { ignoreSearch: true });
          }
          return Response.error();
        })
      )
  );
});
