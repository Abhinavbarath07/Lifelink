"use strict";
/* LifeLink admin: verify and manage members. Shared by /admin.html and the hosted preview.
   Needs a global AD adapter with load(), setUser(id, patch), remove(id) and dismiss(id). */
const $a = id => document.getElementById(id);
const aE = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const aMn = g => String(g || "").replace("-", "−");
const aAgo = t => { if (!t) return "—"; const m = Math.floor((Date.now() - new Date(t)) / 6e4); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.floor(m / 60) + " h ago" : Math.floor(m / 1440) + " d ago"; };
const aDate = d => { if (!d) return "—"; const x = new Date(d); return isNaN(x) ? "—" : x.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); };
const ADISTS = ["Chennai", "Kanchipuram", "Chengalpattu", "Thiruvallur"], AGROUPS = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];
const AS = { users: [], reports: [], log: [], monthly: [], tab: "all", q: "", dist: "", g: "", arm: null, ready: false, failed: false };
let aToastT, aArmT, aOpts = {};

function aToast(t, bad) { const e = $a("a-toast"); if (!e) return; e.textContent = t; e.classList.toggle("bad", !!bad); e.classList.add("show"); clearTimeout(aToastT); aToastT = setTimeout(() => e.classList.remove("show"), 3200); }
function admGate(root, title, text, href, label) { root.innerHTML = `<div class="a-gate"><h1>${aE(title)}</h1><p>${aE(text)}</p>${href ? `<a class="a-b dg" href="${aE(href)}">${aE(label)}</a>` : ""}</div>`; }

function admInit(root, opts) {
  aOpts = opts || {};
  root.innerHTML = `<header class="a-hd"><div class="a-br"><img src="${aE(aOpts.logo || "/img/logo.png")}" alt="" width="36" height="36"><div><b>LifeLink Admin</b><span>Member verification</span></div></div>
<div class="a-hr">${aOpts.back ? '<button class="a-lk" id="a-back">Open app</button>' : '<a class="a-lk" href="/">Open app</a>'}<button class="a-lk" id="a-theme" aria-label="Switch colour theme">Theme</button></div></header>
<main class="a-main"><div class="a-stats" id="a-stats"></div><div class="a-tabs" id="a-tabs" role="tablist"></div>
<div class="a-fil" id="a-fil"><input id="a-q" type="search" placeholder="Search name, mobile or area" aria-label="Search members" autocomplete="off"><select id="a-d" aria-label="District"><option value="">All districts</option>${ADISTS.map(d => `<option>${d}</option>`).join("")}</select><select id="a-g" aria-label="Blood group"><option value="">All blood groups</option>${AGROUPS.map(g => `<option value="${g}">${aMn(g)}</option>`).join("")}</select></div>
<p class="a-hint" id="a-hint"></p><div id="a-list" aria-live="polite"></div></main><div id="a-toast" role="status"></div>`;
  if (aOpts.back) $a("a-back").onclick = aOpts.back;
  $a("a-theme").onclick = () => { if (window.setTheme) setTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark", true); };
  $a("a-q").oninput = e => { AS.q = e.target.value.trim(); AS.arm = null; aList(); };
  $a("a-d").onchange = e => { AS.dist = e.target.value; aList(); }; $a("a-g").onchange = e => { AS.g = e.target.value; aList(); };
  $a("a-tabs").onclick = e => { const b = e.target.closest("[data-t]"); if (!b) return; AS.tab = b.dataset.t; AS.arm = null; aRender(); };
  $a("a-list").onclick = e => { const b = e.target.closest("[data-act]"); if (b) aAct(b); };
  aRender();
}
function admSet(d) { AS.users = d.users || []; AS.reports = d.reports || []; AS.log = d.log || []; AS.monthly = d.monthly || []; AS.ready = true; AS.failed = false; if ($a("a-list")) aRender(); }
async function admLoad() { try { admSet(await AD.load()); } catch (e) { AS.failed = true; if ($a("a-list")) { if (!AS.ready) aRender(); aToast(e.message || "Could not load members.", true); } } }

const aMem = () => AS.users.filter(u => u.role !== "admin");
function aRender() {
  const mem = aMem(), pend = mem.filter(u => !u.verified && !u.blocked).length;
  $a("a-stats").innerHTML = [["Members", mem.length], ["Donors", mem.filter(u => u.donor).length], ["Verified", mem.filter(u => u.verified).length], ["Pending", pend], ["Blocked", mem.filter(u => u.blocked).length], ["Reports", AS.reports.length]].map(s => `<div class="a-st"><b>${s[1]}</b><span>${s[0]}</span></div>`).join("");
  $a("a-tabs").innerHTML = [["pending", "Pending", pend], ["all", "All members", mem.length], ["reports", "Reports", AS.reports.length], ["log", "Activity", AS.log.length], ["stats", "Stats", ""]].map(t => `<button role="tab" aria-selected="${AS.tab === t[0]}" class="${AS.tab === t[0] ? "on" : ""}" data-t="${t[0]}">${t[1]}${t[2] === "" ? "" : `<i>${t[2]}</i>`}</button>`).join("");
  $a("a-fil").hidden = ["reports", "log", "stats"].includes(AS.tab);
  $a("a-hint").textContent = AS.tab === "pending" ? "Check each member's details, call the mobile number if you need to, then tap Verify. The member gets a notification and a blue tick." : AS.tab === "all" ? "Every registered member, newest first." : AS.tab === "log" ? "Everything admins have done: verifications, blocks, removals and dismissed reports." : AS.tab === "stats" ? "Activity for the last six months." : "Reports sent by members. Block the user or dismiss the report.";
  aList();
}
function aList() {
  const el = $a("a-list"), f = u => (!AS.dist || u.district === AS.dist) && (!AS.g || u.g === AS.g) && (!AS.q || (u.name + " " + u.phone + " " + u.area + " " + (u.email || "")).toLowerCase().includes(AS.q.toLowerCase()));
  if (!AS.ready) { el.innerHTML = `<div class="a-empty">${AS.failed ? "Could not load members. Check your connection and try again." : "Loading members…"}</div>`; return; }
  if (AS.tab === "log") { el.innerHTML = AS.log.length ? AS.log.map(aLogRow).join("") : '<div class="a-empty">No admin activity yet.</div>'; return; }
  if (AS.tab === "stats") { const mx = Math.max(1, ...AS.monthly.map(m => m.requests)); el.innerHTML = AS.monthly.length ? AS.monthly.map(m => aMonth(m, mx)).join("") : '<div class="a-empty">No activity to show yet.</div>'; return; }
  if (AS.tab === "reports") { el.innerHTML = AS.reports.length ? AS.reports.map(aReport).join("") : '<div class="a-empty">No reports. Nothing needs your attention.</div>'; return; }
  const rows = aMem().filter(u => AS.tab === "pending" ? !u.verified && !u.blocked : true).filter(f).sort((a, b) => new Date(b.ts || 0) - new Date(a.ts || 0));
  el.innerHTML = rows.length ? rows.map(aCard).join("") : `<div class="a-empty">${AS.tab === "pending" && !AS.q && !AS.dist && !AS.g ? "No members are waiting for verification." : "No members match these filters."}</div>`;
}
const aChip = (c, t) => `<span class="a-chip ${c}">${t}</span>`, aBtn = (act, id, label, cls) => `<button class="a-b ${cls || ""}" data-act="${act}" data-id="${aE(id)}">${label}</button>`;
function aCard(u) {
  const st = u.blocked ? aChip("er", "Blocked") : u.verified ? aChip("ok", "Verified") : aChip("wn", "Pending verification");
  const acts = (u.blocked ? aBtn("unblock", u.id, "Unblock") : aBtn("block", u.id, "Block")) + aBtn("setdon", u.id, "Set last donation") + (AS.arm === u.id + ":rm" ? aBtn("remove", u.id, "Tap again to confirm", "dg") : aBtn("remove", u.id, "Remove"));
  return `<article class="a-card ${u.blocked ? "bl" : u.verified ? "ok" : ""}"><div class="a-top"><span class="a-gb">${u.g ? aE(aMn(u.g)) : "–"}</span><div class="a-mi"><b>${aE(u.name || "Unnamed")}</b><span class="a-s">${aE(u.area || "")}${u.district ? ", " + aE(u.district) : ""}</span></div></div>
<div class="a-chips">${st}${u.donor ? aChip("in", "Registered donor") : aChip("", "Not a donor yet")}</div>
<dl class="a-dl"><div><dt>Mobile</dt><dd>${u.phone ? `<a href="tel:${aE(u.phone)}">${aE(u.phone)}</a>` : "—"}</dd></div><div><dt>Email</dt><dd>${aE(u.email || "—")}</dd></div><div><dt>Last donation</dt><dd>${aDate(u.last)}</dd></div><div><dt>Total donations</dt><dd>${u.donations || 0}</dd></div><div><dt>Joined</dt><dd>${aDate(u.ts)}</dd></div></dl>
<div class="a-act">${acts}</div></article>`;
}
function aReport(r) {
  const t = AS.users.find(u => u.id === r.target);
  return `<article class="a-card"><div class="a-top"><div class="a-mi"><b>${aE(r.targetName || "Deleted user")}</b><span class="a-s">Reported by ${aE(r.byName || "a member")} · ${aE(r.kind || "")} · ${aAgo(r.ts)}</span></div></div><div class="a-chips">${aChip("wn", aE(r.reason || "No reason given"))}</div>
<div class="a-act">${t && !t.blocked && t.role !== "admin" ? aBtn("blockrep", r.target, "Block user", "dg") : ""}${aBtn("dis", r.id, "Dismiss report")}</div></article>`;
}
const A_ACT = { verified: "verified", unverified: "removed verification from", blocked: "blocked", unblocked: "unblocked", removed: "removed member", dismissed: "dismissed a report about", donation: "updated the donation record of" };
const aLogRow = l => `<article class="a-card a-log"><p><b>${aE(l.admin || "An admin")}</b> ${aE(A_ACT[l.action] || l.action)} <b>${aE(l.targetName || "a member")}</b></p><span class="a-s">${aAgo(l.ts)}${l.detail ? " \u00b7 " + aE(l.detail) : ""}</span></article>`;
const aMonth = (m, mx) => `<article class="a-card a-mon"><div class="a-top"><div class="a-mi"><b>${aE(m.label)}</b><span class="a-s">${m.requests ? Math.round(m.accepted / m.requests * 100) + "% of blood requests were accepted" : "No blood requests this month"}</span></div></div><div class="a-bar"><u style="width:${Math.round(m.requests / mx * 100)}%"></u></div><dl class="a-dl">${[["New members", m.members], ["Requests sent", m.requests], ["Accepted", m.accepted], ["Emergencies posted", m.emergencies], ["Emergencies answered", m.answered], ["Verified", m.verified]].filter(x => x[1] !== undefined).map(x => `<div><dt>${x[0]}</dt><dd>${x[1] || 0}</dd></div>`).join("")}</dl></article>`;
function aPatch(id, p) { const u = AS.users.find(x => x.id === id); if (u) Object.assign(u, p); }
async function aAct(b) {
  const id = b.dataset.id, act = b.dataset.act;
  if (act === "remove") { if (AS.arm !== id + ":rm") { AS.arm = id + ":rm"; clearTimeout(aArmT); aArmT = setTimeout(() => { AS.arm = null; aList(); }, 4000); aList(); return; } AS.arm = null; }
  b.disabled = true;
  try {
    if (act === "setdon") { const v = prompt("Verified last whole-blood donation date (YYYY-MM-DD). Leave empty to clear.", (AS.users.find(u => u.id === id) || {}).last ? String((AS.users.find(u => u.id === id) || {}).last).slice(0, 10) : ""); if (v === null) { aRender(); return; } await AD.setUser(id, { last: v.trim() }); aPatch(id, { last: v.trim() || null }); aToast("Donation record updated. Availability recalculated."); }
    else if (act === "block" || act === "unblock" || act === "blockrep") { await AD.setUser(id, { blocked: act !== "unblock" }); aPatch(id, { blocked: act !== "unblock" }); aToast(act === "unblock" ? "Member unblocked." : "Member blocked."); }
    else if (act === "remove") { await AD.remove(id); AS.users = AS.users.filter(u => u.id !== id); AS.reports = AS.reports.filter(r => r.target !== id); aToast("Member removed."); }
    else if (act === "dis") { await AD.dismiss(id); AS.reports = AS.reports.filter(r => r.id !== id); aToast("Report dismissed."); }
  } catch (e) { aToast(e.message || "Something went wrong.", true); }
  aRender(); admLoad();
}
