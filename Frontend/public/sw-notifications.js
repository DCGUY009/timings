// Loaded by the generated service worker.

// Sent by the server: a step change while the app sleeps, or a practice reminder.
self.addEventListener('push', (event) => {
  let message;
  try {
    message = event.data.json();
  } catch {
    message = { kind: 'reminder', title: 'Timings', body: '', url: '/' };
  }
  const url = String(message.url || '/');
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      // step alerts replace each other; each reminder stands on its own
      tag: message.kind === 'alert' ? 'timings-routine' : `timings-reminder-${url}`,
      renotify: true,
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      data: { url, open: message.kind === 'reminder' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  const { url = '/', open = false } = event.notification.data || {};
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const [client] = windows;
      if (!client) return self.clients.openWindow(url);
      await client.focus();
      // The app decides whether it can leave the current screen (never a running routine).
      if (open) client.postMessage({ type: 'open-url', url });
    }),
  );
});
