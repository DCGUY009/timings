// Loaded by the generated service worker: tapping a notification opens the app.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      // Focus without navigating, so a running routine is not reloaded.
      if (windows.length) return windows[0].focus();
      return self.clients.openWindow(event.notification.data?.url || '/');
    }),
  );
});
