// Minimal service worker: only makes the page installable as an app.
// It deliberately caches NOTHING, so the board always loads fresh data and code.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => { /* pass through to the network */ });
