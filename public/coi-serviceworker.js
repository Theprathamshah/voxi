/*
 * Retired. Voxi used coi-serviceworker to force cross-origin isolation; it is
 * no longer needed. Browsers that still have the old worker installed fetch
 * this file on their next visit, and this version removes itself.
 * Safe to delete this file a few months after deploying.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    self.registration
      .unregister()
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => clients.forEach((client) => client.navigate(client.url)))
  );
});
