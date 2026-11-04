self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(clients.claim()));
// Background push: show a notification unless the app is already open and visible
self.addEventListener("push", e => {
  let d = {}; try { d = e.data.json(); } catch (x) {}
  e.waitUntil((async () => {
    const cl = await clients.matchAll({ type: "window", includeUncontrolled: true });
    if (cl.some(c => c.visibilityState === "visible")) return;
    await self.registration.showNotification(d.title || "LifeLink", { body: d.body || "", tag: d.tag || "lifelink", renotify: true });
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(cl => cl.length ? cl[0].focus() : clients.openWindow("/")));
});
