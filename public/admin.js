"use strict";
/* REST adapter and start-up for /admin.html */
const AD = {
  async api(p, o = {}) {
    const r = await fetch("/api" + p, { method: o.method || "GET", credentials: "same-origin", headers: o.body ? { "Content-Type": "application/json" } : {}, body: o.body ? JSON.stringify(o.body) : undefined });
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok) { const e = new Error(j.error || "Something went wrong"); e.status = r.status; throw e; }
    return j;
  },
  load: () => AD.api("/admin/summary"),
  setUser: (id, patch) => AD.api("/admin/users/" + id, { method: "PATCH", body: patch }),
  remove: id => AD.api("/admin/users/" + id, { method: "DELETE" }),
  dismiss: id => AD.api("/admin/reports/" + id, { method: "DELETE" })
};
(async () => {
  const root = $a("adm"); let me = null;
  try { me = await AD.api("/me"); } catch (e) {}
  if (!me) return admGate(root, "Sign in first", "Log in to LifeLink with your admin mobile number, then open this page again.", "/", "Go to LifeLink");
  if (me.role !== "admin") return admGate(root, "Admins only", "This account is not an administrator. Add your number to ADMIN_PHONES in .env, restart the server and log in again.", "/", "Back to LifeLink");
  admInit(root, { logo: "/img/logo.png" }); admLoad();
  setInterval(() => { if (!document.hidden) admLoad(); }, 30000);
})();
