const CACHE_NAME = "pebble-shell-v4";
const STATIC_ASSETS = [
  "/manifest.webmanifest",
  "/favicon.png",
  "/icons/pebble-logo.png",
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png",
  "/sounds/fresh.mp3",
  "/sounds/soft.mp3",
  "/sounds/modern-reminder.mp3",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  // Network-first for HTML navigations with cached fallback
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const clone = res.clone();
          if (res.ok && !url.pathname.startsWith("/verify-email")) {
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match("/home")))
    );
    return;
  }

  // Cache-first for static icons/assets and alarm sounds
  if (
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/sounds/") ||
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".ico") ||
    url.pathname.endsWith(".mp3")
  ) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (res.ok) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
            }
            return res;
          })
      )
    );
  }
});

// Web Push notification receiver
self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload = {
    title: "Pebble Reminder",
    body: "",
    url: "/home",
    requireInteraction: false,
    renotify: false,
    tag: undefined,
    actions: undefined,
    actionToken: undefined,
    alarmId: undefined,
  };
  try {
    payload = { ...payload, ...event.data.json() };
  } catch {
    payload.body = event.data.text();
  }

  const options = {
    body: payload.body,
    icon: "/icons/icon-192x192.png",
    badge: "/icons/icon-192x192.png",
    tag: payload.tag,
    renotify: Boolean(payload.renotify),
    requireInteraction: Boolean(payload.requireInteraction),
    vibrate: payload.requireInteraction ? [260, 120, 260, 120, 260] : [200, 100, 200],
    actions: Array.isArray(payload.actions) ? payload.actions : undefined,
    data: {
      url: payload.url || "/home",
      actionToken: payload.actionToken || null,
      alarmId: payload.alarmId || null,
    },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || "/home";
  const action = event.action;

  if ((action === "snooze" || action === "dismiss") && data.actionToken) {
    event.waitUntil(
      fetch("/api/alarms/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          token: data.actionToken,
          alarmId: data.alarmId,
        }),
      })
        .catch(() => {})
        .then(() => self.clients.matchAll({ type: "window", includeUncontrolled: true }))
        .then((clients) => {
          for (const client of clients) {
            client.postMessage({ type: "pebble-sync-now" });
          }
        })
    );
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
