/* Studio Atlas beta: no persistent response cache, no queued writes, no automatic takeover. */
const OFFLINE = `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Studio Atlas — Connessione non disponibile</title><style>body{font:1rem system-ui;background:#f4f0e7;color:#202521;max-width:36rem;margin:10vh auto;padding:1.5rem}h1{color:#244f45}a{color:#244f45}</style><main><h1>Connessione non disponibile</h1><p>Studio Atlas richiede una connessione per aprire o ricaricare questa pagina. I dati locali non sono stati cancellati. Non eliminare i dati del sito.</p><p>Quando la connessione torna disponibile, <a href="/">riapri Studio Atlas</a>.</p></main></html>`;
function isApplicationNavigation(request) {
  const url = new URL(request.url);
  return request.method === 'GET' && request.mode === 'navigate' &&
    url.origin === self.location.origin &&
    (/^\/(?:nuovo|attivita|edutwin)?\/?$/.test(url.pathname) || /^\/percorso\/[^/]+\/?$/.test(url.pathname));
}
self.addEventListener('fetch', event => {
  if (!isApplicationNavigation(event.request)) return;
  event.respondWith((async () => {
    try {
      // Preserve 401, 403, redirects and service failures as returned by the network.
      return await fetch(event.request, {cache: 'no-store'});
    } catch {
      return new Response(OFFLINE, {status: 503, headers: {
        'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff'
      }});
    }
  })());
});
