// The staff app's helper. It keeps only a "no connection" page and the icons on the device.
// Staff pages and figures are never stored, so a lost phone holds no company records.
const CACHE = "rick-staff-v2";
const KEEP = ["/offline.html", "/icons/app-192.png", "/images/rick-investments-logo.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(KEEP)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => (await caches.match("/offline.html")) || Response.error()));
    return;
  }
  const url = new URL(request.url);
  if (url.origin === self.location.origin && KEEP.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
  }
});

// Alerts from the server: a new order, a payment to approve, low stock. Tapping one opens the page it is about.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  event.waitUntil(
    self.registration.showNotification(data.title || "Rick Staff", {
      body: data.body || "Something needs your attention.",
      icon: "/icons/app-192.png",
      badge: "/icons/app-192.png",
      tag: data.tag ? `${data.tag}-${Date.now()}` : undefined,
      data: { link: data.link || "/staff/alerts" },
      vibrate: [200, 100, 200],
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = new URL((event.notification.data && event.notification.data.link) || "/staff", self.location.origin);
  if (link.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of open) {
        if (new URL(client.url).origin === link.origin && "focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(link.href);
          return;
        }
      }
      await self.clients.openWindow(link.href);
    })(),
  );
});
