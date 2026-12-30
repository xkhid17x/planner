const CACHE = "planner-v19";
const STATIC = u => u.origin === location.origin
  || ["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com", "pkg.api.bible"].includes(u.hostname);

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE));
});
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || !STATIC(u) || u.hostname.endsWith(".supabase.co")) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) {
        const copy = r.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return r;
    }).catch(() => caches.match(e.request))
  );
});
self.addEventListener("push", e => {
  let d = { title: "Ministry Planner", body: "You have a task reminder." };
  try { if (e.data) d = { ...d, ...e.data.json() }; } catch (_) {}
  e.waitUntil(registration.showNotification(d.title, { body: d.body, icon: "icon-192.png", badge: "icon-192.png" }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true })
    .then(windows => windows.length ? windows[0].focus() : clients.openWindow("./")));
});











