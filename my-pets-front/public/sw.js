// Service worker de PetHealth: solo recibe notificaciones y abre la app al tocarlas.
// No guarda la app para usarla sin conexión.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data ? event.data.text() : '' } }
  event.waitUntil(self.registration.showNotification(data.title || 'PetHealth', {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/badge-96.png',
    lang: 'es-AR',
    tag: data.tag,
    renotify: !!data.tag, // con la misma etiqueta reemplaza la anterior pero vuelve a sonar
    data: { url: data.url || '/app' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/app', self.location.origin).href
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const w of windows) {
      if (new URL(w.url).origin === self.location.origin && 'focus' in w) {
        await w.focus()
        return 'navigate' in w ? w.navigate(url) : undefined
      }
    }
    return self.clients.openWindow(url)
  })())
})
