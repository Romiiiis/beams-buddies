// Phone notifications only: this worker deliberately caches nothing, so the app is always the latest version.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('push', event => {
  let message = {}
  try {
    message = event.data ? event.data.json() : {}
  } catch {
    // an empty or unreadable message still shows something
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'Jobyra', {
      body: message.body || '',
      icon: '/icons/icon-192-v2.png',
      tag: message.tag,
      data: { url: message.url || '/dashboard' },
    })
  )
})

// Tapping one opens that record, in the open app if there is one
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/dashboard', self.location.origin).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find(w => new URL(w.url).pathname.startsWith('/dashboard'))
      if (open) {
        await open.focus()
        if ('navigate' in open) await open.navigate(url).catch(() => self.clients.openWindow(url))
        return
      }
      await self.clients.openWindow(url)
    })()
  )
})
