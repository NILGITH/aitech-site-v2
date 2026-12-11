// Service worker minimal : rend l'application installable. Aucune donnée de compte n'est mise en cache.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return
  e.respondWith(fetch(e.request).catch(() => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;padding:32px;text-align:center"><h1>Hors connexion</h1><p>Reconnectez-vous à Internet puis rouvrez l’application.</p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } })))
})
