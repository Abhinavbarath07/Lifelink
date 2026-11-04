"use strict";
/* Data adapter for the full-stack project (REST + Socket.io) */
const b64 = k => { const p = "=".repeat((4 - k.length % 4) % 4), r = atob((k + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
const A = {
  otp: true, sock: null,
  async api(p, o = {}) {
    const r = await fetch("/api" + p, { method: o.method || "GET", credentials: "same-origin", headers: o.body ? { "Content-Type": "application/json" } : {}, body: o.body ? JSON.stringify(o.body) : undefined });
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok) { if (j.blocked) { document.querySelectorAll(".scr").forEach(s => s.hidden = true); $("load").hidden = false; $("load").textContent = j.error; if (A.sock) A.sock.disconnect(); } const e = new Error(j.error || "Something went wrong. Please try again."); e.status = r.status; throw e; }
    return j;
  },
  /* sign in with the mobile number only (no OTP) */
  async phoneLogin(phone) { A.phone = phone; return A.api("/auth/login", { method: "POST", body: { phone } }); },
  async createAccount(b) { S.me = (await A.api("/auth/signup", { method: "POST", body: { phone: A.phone, name: b.name, area: b.area, g: b.g, email: b.email, gender: b.gender, dob: b.dob } })).user; },
  async deleteAccount() { await A.api("/me", { method: "DELETE" }); location.reload(); },
  async logout() { try { await A.api("/auth/logout", { method: "POST" }); } catch (e) {} location.reload(); },
  search(p) { return A.api("/donors?" + new URLSearchParams({ g: p.g, district: p.dist, area: p.from, av: p.av ? 1 : 0, verified: p.ver ? 1 : 0, radius: 100 })); },
  async sendRequest(p) { await A.api("/requests", { method: "POST", body: p }); await A.loadReqs(); },
  async respond(id, acc) { await A.api("/requests/" + id, { method: "PATCH", body: { status: acc ? "accepted" : "declined" } }); await A.loadReqs(); if (acc) await A.reloadMe(); },
  async next(id) { const j = await A.api("/requests/" + id + "/next", { method: "POST" }); await A.loadReqs(); return j.name; },
  async postAnn(p) { await A.api("/announcements", { method: "POST", body: p }); await A.loadAnns(); },
  async help(id) { await A.api("/announcements/" + id + "/help", { method: "POST" }); await A.loadAnns(); await A.reloadMe(); },
  async resolve(id) { await A.api("/announcements/" + id + "/resolve", { method: "PATCH" }); await A.loadAnns(); },
  async remove(id) { await A.api("/announcements/" + id, { method: "DELETE" }); await A.loadAnns(); },
  async saveProfile(b) { S.me = await A.api("/me", { method: "PUT", body: b }); UI.changed(); A.loadAnns(); },
  async setAvail(v) { S.me = await A.api("/me/availability", { method: "PATCH", body: { av: v } }); },
  async recordDonation() { S.me = await A.api("/me/donation", { method: "POST" }); UI.changed(); },
  report: p => A.api("/reports", { method: "POST", body: { kind: p.kind, targetId: p.targetId, ref: p.ref, reason: p.reason } }),
  async reloadMe() { try { S.me = await A.api("/me"); UI.changed(); } catch (e) {} },
  async loadReqs() { S.reqs = await A.api("/requests"); S.ready.reqs = true; UI.changed(); },
  async loadAnns() { S.anns = await A.api("/announcements"); S.ready.anns = true; UI.changed(); },
  async loadNews() { try { S.news = await A.api("/news"); } catch (e) { S.news = null; } UI.newsChanged(); },
  async refreshNews() { const r = await A.api("/news/refresh", { method: "POST" }); S.news = r; UI.newsChanged(); return r; },
  refresh() { A.connect(); A.loadReqs().catch(er); A.loadAnns().catch(er); A.loadNews(); if ("Notification" in window && Notification.permission === "granted") A.pushSetup(false).catch(() => {}); },
  async pushSetup(ask) {
    if (!("serviceWorker" in navigator) || !("Notification" in window)) return;
    const reg = await navigator.serviceWorker.register("/sw.js"); if (ask && Notification.permission === "default") await Notification.requestPermission();
    if (Notification.permission !== "granted") return; const { key } = await A.api("/push/key"); if (!key || !reg.pushManager) return;
    let sub = await reg.pushManager.getSubscription(); if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
    await A.api("/push/subscribe", { method: "POST", body: { subscription: sub.toJSON() } });
  },
  connect() {
    /* no live socket (for example on Vercel): check for new requests and emergencies every 20 seconds while the app is open */
    if (typeof io === "undefined") { if (!A.poll) A.poll = setInterval(() => { if (!document.hidden && S.me) { A.loadReqs().catch(() => {}); A.loadAnns().catch(() => {}); } }, 20000); return; }
    if (A.sock) return; const s = A.sock = io();
    s.on("request:new", d => { UI.notify("Blood request for you", `${d.name} needs ${mn(d.g)} blood near ${d.area}`, "req"); A.loadReqs(); });
    s.on("request:update", () => A.loadReqs()); s.on("announcement:new", () => A.loadAnns()); s.on("announcement:update", () => A.loadAnns()); s.on("donors:update", () => UI.donorsChanged());
    s.on("verified", () => { S.me.verified = true; UI.changed(); UI.notify("You are verified", "An administrator verified your donor profile.", "ver"); });
  }
};
(async () => {
  try { const a = await A.api("/areas"); AREAS = a.areas; DIST = a.districts; init(); } catch (e) { $("load").textContent = "Could not reach the server."; return; }
  let me = null; try { me = await A.api("/me"); } catch (e) {}
  UI.start(me);
})();
