const version = 'krikbuzz-v1'
self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      const html = await (await fetch('/')).text()
      const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
      await cache.addAll(['/', '/stadium.webp', '/mark.svg', '/icon-192.png', '/manifest.webmanifest', ...assets])
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== version) await caches.delete(key)
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== location.origin || url.pathname.startsWith('/api/') || event.request.method !== 'GET') return
  event.respondWith(
    (async () => {
      const cache = await caches.open(version)
      const request = event.request
      try {
        const response = await fetch(request)
        if (response.ok) await cache.put(request, response.clone())
        return response
      } catch {
        return (await cache.match(request)) || (await cache.match('/'))
      }
    })(),
  )
})
self.addEventListener('push', (event) =>
  event.waitUntil(
    self.registration.showNotification('Wicket! · Krikbuzz Live', {
      body: event.data.text(),
      icon: '/icon-192.png',
    }),
  ),
)
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow('/'))
})
