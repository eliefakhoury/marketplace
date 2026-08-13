/**
 * AutoMoto Service Worker
 * Handles Web Push notifications.
 */

self.addEventListener('push', (event) => {
  let data = { title: 'AutoMoto', body: '' };
  try {
    data = event.data ? event.data.json() : data;
  } catch { /* ignore parse errors */ }

  event.waitUntil(
    self.registration.showNotification(data.title || 'AutoMoto', {
      body: data.body || '',
      icon: self.registration.scope + 'favicon.svg',
      badge: self.registration.scope + 'favicon.svg',
      data: { url: data.url || '/account' },
      requireInteraction: false,
      vibrate: [200, 100, 200],
      renotify: true,
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url;
  if (url) {
    event.waitUntil(
      clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(url) && 'focus' in client) {
            return client.focus();
          }
        }
        return clients.openWindow(url);
      })
    );
  }
});
