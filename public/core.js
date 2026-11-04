"use strict";
/* LifeLink UI core: shared by the full-stack project and the hosted preview. The data layer lives in an adapter (global A). */
const $ = id => document.getElementById(id);
const S = { me: null, donors: [], reqs: { incoming: [], outgoing: [] }, anns: [], news: undefined, ready: { donors: false, reqs: false, anns: false } };
let AREAS = {}, DIST = [], tabNow = "home", rep = null, tt, rtimer, loginPhone = "", donArm = false, donT, notifs = [];
const seenAnn = new Set(); let annsInit = false, prevOut = null;
const has = () => !!(S.me && S.me.name && S.me.area), isDonor = () => !!(S.me && S.me.donor && S.me.g);
const reduce = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
const opt = a => a.map(x => `<option>${x}</option>`).join("");
const badge = (id, n) => { $(id).hidden = !n; $(id).textContent = n; };
function toast(t, bad) { const e = $("toast"); e.textContent = t; e.classList.toggle("bad", !!bad); e.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => e.classList.remove("show"), 3400); }
const er = e => toast((e && e.message) || String(e), true);
async function busy(b, fn) { if (b) { b.classList.add("ld"); b.disabled = true; } try { return await fn(); } finally { if (b) { b.classList.remove("ld"); b.disabled = false; } } }
function fieldErr(id, msg) { const e = $(id + "E"), i = $(id); if (e) e.textContent = msg || ""; if (i) i.setAttribute("aria-invalid", msg ? "true" : "false"); return !msg; }
const show = id => { document.querySelectorAll(".scr").forEach(s => s.hidden = s.id !== id); window.scrollTo(0, 0); };
const UI = { changed() { renderAll(); }, donorsChanged() { search(); }, newsChanged() { renderNews(S.news); }, notify, start };

/* ---------- notifications ---------- */
const tabOf = { req: "req", ann: "ann", resp: "req", ver: "prof", new: "home" };
function bellItems() {
  const d = [];
  S.reqs.incoming.filter(r => r.status === "pending").forEach(r => d.push({ title: "Blood request", body: `${r.fromName} needs ${mn(r.g)} blood${r.hospital ? " at " + r.hospital : " near " + r.area}`, tab: "req", unread: true }));
  S.anns.filter(a => a.canHelp && !a.helped && !a.resolved).forEach(a => d.push({ title: "Emergency: " + mn(a.g) + " needed", body: `${a.hospital || a.area}, ${a.district}`, tab: "ann", unread: true }));
  return d.concat(notifs);
}
function rBell() { const it = bellItems(); badge("bb", it.filter(i => i.unread).length); $("bp").innerHTML = vBell(it); }
function notify(title, body, tag) {
  notifs.unshift({ title, body, tab: tabOf[tag] || "home", unread: true }); notifs.length = Math.min(notifs.length, 15); rBell(); toast(title + ": " + body);
  if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
  if (navigator.serviceWorker) navigator.serviceWorker.ready.then(r => r.showNotification(title, { body, tag, renotify: true })).catch(() => { try { new Notification(title, { body, tag }); } catch (e) {} }); else { try { new Notification(title, { body, tag }); } catch (e) {} }
}
function nState() {
  const ok = "Notification" in window, p = ok ? Notification.permission : "none";
  document.querySelectorAll(".nbox").forEach(b => { b.hidden = !ok || p === "granted"; b.querySelector(".nmsg").textContent = p === "denied" ? "Notifications are blocked. Allow them in your browser's site settings to receive blood alerts." : "Turn on notifications to know when someone needs your blood or replies to your request."; b.querySelector(".nbtn").hidden = p !== "default"; });
}

/* ---------- setup ---------- */
function fillAA() { $("aa").innerHTML = Object.keys(AREAS).filter(k => AREAS[k][2] === $("ad").value).map(k => `<option>${k}</option>`).join(""); }
const sync = id => document.querySelectorAll("#ch_" + id + " .chip").forEach(c => { const on = c.textContent === $(id).value; c.classList.toggle("on", on); c.setAttribute("aria-pressed", on); });
function init() {
  const ao = DIST.map(x => `<optgroup label="${x}">` + Object.keys(AREAS).filter(k => AREAS[k][2] === x).map(k => `<option>${k}</option>`).join("") + "</optgroup>").join("");
  ["aa2", "from", "pa"].forEach(i => $(i).innerHTML = ao);
  $("dist").innerHTML = '<option value="">All 4 districts</option>' + opt(DIST); $("ad").innerHTML = opt(DIST); fillAA(); $("ad").onchange = fillAA;
  $("grp").innerHTML = opt(GROUPS); $("ag").innerHTML = opt(GROUPS); $("pg").innerHTML = '<option value="">Select</option>' + opt(GROUPS); $("ag2").innerHTML = '<option value="">Select</option>' + opt(GROUPS); $("grp").value = "O+"; $("ag").value = "O+";
  ["grp", "ag", "pg", "ag2"].forEach(id => {
    const s = $(id); s.hidden = true; const d = document.createElement("div"); d.className = "chips"; d.id = "ch_" + id; d.setAttribute("role", "group"); d.setAttribute("aria-label", "Blood group");
    d.innerHTML = GROUPS.map(g => `<button type="button" class="chip">${g}</button>`).join(""); s.after(d);
    d.onclick = e => { if (!e.target.classList.contains("chip")) return; s.value = e.target.textContent; s.dispatchEvent(new Event("input")); sync(id); }; sync(id);
  });
  $("pp").readOnly = true;
  document.querySelectorAll("#nav button").forEach(b => b.onclick = () => tab(b.dataset.t));
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-tab],[data-info],[data-tip],[data-readall],[data-donated],[data-rep],[data-themeset]"), d = t ? t.dataset : {};
    if (d.tab) { tab(d.tab); $("bp").hidden = true; $("am").hidden = true; }
    if (d.info) openInfo(d.info);
    if (d.tip) nextTip();
    if (d.readall) { notifs.forEach(n => n.unread = false); rBell(); }
    if (d.donated) recordDonation(t);
    if (d.themeset) setTheme(d.themeset, true);
    if (d.rep) { rep = d; $("rept").textContent = "Report " + d.tn; $("rep").hidden = false; $("rer").focus(); }
    if (!e.target.closest(".bellw")) $("bp").hidden = true;
    if (!e.target.closest(".acw")) $("am").hidden = true;
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { $("bp").hidden = true; $("am").hidden = true; $("rep").hidden = true; $("info").hidden = true; } });
  ["from", "dist", "grp", "av", "vo"].forEach(i => $(i).addEventListener("input", search));
  $("theme").onclick = () => setTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark", true);
  $("bell").onclick = () => { try { if ("Notification" in window && Notification.permission === "default") A.pushSetup(true).then(nState).catch(() => {}); } catch (e) {} $("am").hidden = true; $("bp").hidden = !$("bp").hidden; if (!$("bp").hidden) rBell(); };
  $("acct").onclick = () => { $("bp").hidden = true; $("am").hidden = !$("am").hidden; };
  document.querySelectorAll("#out,#out2").forEach(b => b.onclick = () => A.logout());
  $("delacc").onclick = delAccount;
  document.querySelectorAll(".avc").forEach(c => c.onchange = async e => { try { await A.setAvail(e.target.checked); toast(e.target.checked ? "You are shown as available" : "You are shown as unavailable"); renderAll(); } catch (x) { er(x); renderAll(); } });
  document.querySelectorAll(".nbtn").forEach(b => b.onclick = async () => { try { if (A.pushSetup) await A.pushSetup(true); else await Notification.requestPermission(); } catch (e) {} nState(); });
  if ($("lsend")) {
  $("lsend").onclick = () => sendCode();
  $("lp").addEventListener("keydown", e => { if (e.key === "Enter" && A.otp) sendCode(); });
  }
  $("asave").onclick = saveAccount; $("psave").onclick = saveProfile; $("apost").onclick = postAnn;
  $("home").addEventListener("click", onNews); $("list").onclick = onList; $("rin").onclick = onIn; $("rout").onclick = onOut; $("afeed").onclick = onAnn;
  $("repx").onclick = () => { $("rep").hidden = true; }; $("infox").onclick = () => { $("info").hidden = true; };
  $("reps").onclick = e => busy(e.currentTarget, async () => { if (!rep) return; try { await A.report({ kind: rep.rep, targetId: rep.tid, ref: rep.ref || "", reason: $("rer").value, targetName: rep.tn }); $("rep").hidden = true; toast("Report sent. Thank you for helping keep LifeLink safe."); } catch (x) { er(x); } });
  setTheme(document.documentElement.getAttribute("data-theme")); nState();
}
function openInfo(k) { const i = INFO[k]; if (!i) return; $("infot").textContent = i[0]; $("infob").innerHTML = i[1]; $("info").hidden = false; $("infox").focus(); }

/* ---------- sign in ---------- */
function showAuth(step) {
  $("load").hidden = true; $("me").hidden = true; ["l1", "l2", "l3"].forEach(k => { const e = $(k); if (e) e.hidden = k !== step; }); show("s-login");
  if (step === "l3") { const ph = A.phone || ""; $("mb2").value = ph.replace(/^\+91/, "+91 "); $("db2").max = new Date().toISOString().slice(0, 10); $("an2").focus(); } else if (step === "l1" && $("lp")) $("lp").focus();
}
async function sendCode(resend) {
  const d = resend === true ? loginPhone.slice(-10) : $("lp").value.replace(/\D/g, "").slice(-10);
  if (d.length !== 10) { $("lm").textContent = "Enter your 10-digit mobile number."; $("lp").setAttribute("aria-invalid", "true"); return; }
  $("lm").textContent = ""; $("lp").setAttribute("aria-invalid", "false");
  await busy($("lsend"), async () => {
    try { loginPhone = "+91" + d; const j = await A.phoneLogin(loginPhone); if (j.exists) { S.me = j.user; enter(); } else showAuth("l3"); }
    catch (e) { $("lm").textContent = e.message; }
  });
}
async function saveAccount() {
  const name = $("an2").value.trim(), em = $("em").value.trim(), ph = A.otp ? "" : $("lp").value.trim(); $("lm").textContent = "";
  if (!name) { $("lm").textContent = "Please enter your name."; $("an2").setAttribute("aria-invalid", "true"); return; }
  if (!A.otp && !/^[+\d\s-]{8,15}$/.test(ph)) { $("lm").textContent = "Enter a valid mobile number."; return; }
  if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { $("lm").textContent = "Enter a valid email or leave it empty."; return; }
  if (!$("gn2").value) { $("lm").textContent = "Please choose your gender."; return; }
  const dob = $("db2").value, yrs = dob ? (Date.now() - new Date(dob).getTime()) / 31557600000 : 0;
  if (!dob || !(yrs >= 5 && yrs <= 110)) { $("lm").textContent = "Please enter your date of birth."; return; }
  if (!$("ag2").value) { $("lm").textContent = "Please choose your blood group."; return; }
  await busy($("asave"), async () => { try { await A.createAccount({ name, area: $("aa2").value, g: $("ag2").value, email: em, phone: ph, gender: $("gn2").value, dob }); if (A.otp) { enter(true); } } catch (e) { $("lm").textContent = e.message; } });
}
function start(me) { if (me) { S.me = me; enter(); } else showAuth(A.otp ? "l1" : "l3"); }
function enter(first) { $("load").hidden = true; if (!has()) { showAuth("l3"); return; } openApp(first); }
function openApp(first) {
  $("me").hidden = false; fillProfile(); $("tip").innerHTML = tipCard(); nState(); if (!$("from").dataset.set) { $("from").value = S.me.area; $("from").dataset.set = 1; }
  const a = $("s-login"), go = () => { show("s-app"); tab("home"); if (first) toast("Welcome, " + S.me.name + ". Open Profile to register as a donor."); };
  if (!a.hidden && !reduce()) { a.classList.add("out"); setTimeout(() => { a.classList.remove("out"); go(); }, 260); } else go();
  renderAll(); renderNews(S.news); A.refresh();
}

/* ---------- navigation and rendering ---------- */
function tab(t) {
  tabNow = t; document.querySelectorAll("#nav button").forEach(b => { const on = b.dataset.t === t; b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  ["home", "find", "req", "ann", "prof"].forEach(k => $(k).hidden = k !== t);
  const s = $(t); s.classList.add("fresh"); setTimeout(() => s.classList.remove("fresh"), 700); window.scrollTo(0, 0);
  if (t === "find") search();
}
function paint() {
  const m = S.me; $("av0").textContent = initials(m.name); $("wg").textContent = m.donor && m.g ? mn(m.g) + " donor" : "Member"; $("who").innerHTML = esc(m.name) + vtag(m.verified);
  $("amn").textContent = m.name; $("amg").textContent = (m.g ? mn(m.g) + " \u00b7 " : "") + m.phone; $("qwrap").hidden = !isDonor(); { const al = $("adminlnk"); if (al) al.hidden = m.role !== "admin"; }
}
function fillProfile() {
  const m = S.me; $("pn").value = m.name || ""; $("pe").value = m.email || ""; $("pp").value = m.phone || ""; $("pg").value = m.g || ""; sync("pg");
  $("pa").value = m.area; $("pl").value = m.last ? String(m.last).slice(0, 10) : ""; $("pdn").value = m.donations || 0; $("pd").checked = !!m.donor;
  const e = m.el || {}; $("pag").value = e.age || ""; $("pkg").value = e.kg || ""; $("pq1").checked = !!e.ill; $("pq2").checked = !!e.tat; $("pq3").checked = !!e.med;
}
function renderAll() {
  if (!has()) return; paint(); renderHome(S.me, S.me.verified); renderProfile(S.me, S.me.verified); rFind(); rReq(); rAnn(); rBadges(); rBell();
}
function rBadges() {
  badge("br", S.reqs.incoming.filter(r => r.status === "pending").length + S.reqs.outgoing.filter(r => r.canNext).length);
  const m = S.anns.filter(a => a.canHelp && !a.helped && !a.resolved); badge("ba", m.length); $("banner").hidden = !m.length;
  if (m.length) $("bt").textContent = m.length + " emergency request" + (m.length > 1 ? "s" : "") + " match your blood group near you. Select to view.";
}
async function search() {
  if (!has() || $("find").hidden) return;
  try { S.donors = await A.search({ g: $("grp").value, from: $("from").value, dist: $("dist").value, av: $("av").checked, ver: $("vo").checked }); S.ready.donors = true; rFind(); } catch (e) { er(e); }
}
function rFind() {
  if (!has() || $("find").hidden) return; $("cnt").textContent = S.donors.length;
  $("list").innerHTML = !S.ready.donors ? skel(3) : S.donors.length ? S.donors.map(d => vDonor(d, S.reqs.outgoing.some(r => r.to === d.id && r.status === "pending" && r.g === $("grp").value))).join("") : empty("search", "No donors match these filters yet. Try all districts, or alert everyone nearby.", btn('data-tab="ann"', "Create an emergency request"));
}
function reqDetails() { const u = Math.floor(+$("rqu").value) || 1; return { hospital: $("rqh").value.trim().slice(0, 80), units: Math.min(20, Math.max(1, u)), urgency: $("rqg").value }; }
async function onList(e) {
  const b = e.target.closest("[data-ask]"); if (!b) return; if (!fieldErr("rqu", ($("rqu").value && (+$("rqu").value < 1 || +$("rqu").value > 20)) ? "Units must be between 1 and 20." : "")) return;
  await busy(b, async () => { try { await A.sendRequest({ to: b.dataset.ask, g: $("grp").value, area: $("from").value, ...reqDetails() }); toast("Request sent. The donor is being notified."); tab("req"); } catch (x) { er(x); } });
}
function rReq() {
  $("rin").innerHTML = !S.ready.reqs ? skel(2) : S.reqs.incoming.length ? S.reqs.incoming.map(r => vReq(r, "in")).join("") : empty("inbox", "No one has asked you for blood yet. You will be notified when someone does.");
  $("rout").innerHTML = !S.ready.reqs ? skel(2) : S.reqs.outgoing.length ? S.reqs.outgoing.map(r => vReq(r, "out")).join("") : empty("search", "You have not asked anyone yet.", btn('data-tab="find"', "Find donors"));
  if (S.ready.reqs) { if (prevOut) S.reqs.outgoing.forEach(r => { if (prevOut[r.id] === "pending" && r.status !== "pending") r.status === "expired" ? notify("No reply from " + r.toName, "We asked the next donor automatically.", "resp") : notify(r.status === "accepted" ? r.toName + " can donate" : r.toName + " is not available", r.status === "accepted" ? "Open Requests to see the contact number." : "Open Requests to ask the next donor.", "resp"); }); prevOut = Object.fromEntries(S.reqs.outgoing.map(r => [r.id, r.status])); }
}
async function onIn(e) {
  const b = e.target.closest("[data-acc],[data-dec]"); if (!b) return;
  await busy(b, async () => { try { await A.respond(b.dataset.acc || b.dataset.dec, !!b.dataset.acc); toast(b.dataset.acc ? "Accepted. The requester can now see your number." : "Rejected. Your number stays private."); } catch (x) { er(x); } });
}
async function onOut(e) {
  const b = e.target.closest("[data-next]"); if (!b) return;
  await busy(b, async () => { try { const n = await A.next(b.dataset.next); toast("Request sent to " + n); } catch (x) { er(x); } });
}
function rAnn() {
  $("afeed").innerHTML = !S.ready.anns ? skel(2) : S.anns.length ? S.anns.map(vAnn).join("") : `<div class="panel">${empty("alert", "No emergency requests right now. New requests from members appear here.")}</div>`;
  if (S.ready.anns) { S.anns.forEach(a => { if (!seenAnn.has(a.id)) { seenAnn.add(a.id); if (annsInit && a.canHelp && !a.helped) notify("Emergency: " + mn(a.g) + " blood needed", (a.hospital || a.area) + ", " + a.district, "ann"); } }); annsInit = true; }
}
async function onAnn(e) {
  const b = e.target.closest("[data-help],[data-done],[data-del]"); if (!b) return; const d = b.dataset;
  await busy(b, async () => { try { if (d.help) { await A.help(d.help); toast("Thank you. You can now see the poster's number."); } else if (d.done) { await A.resolve(d.done); toast("Marked as fulfilled."); } else { await A.remove(d.del); toast("Request deleted."); } } catch (x) { er(x); } });
}
async function postAnn() {
  const u = Math.floor(+$("au").value) || 0; let ok = true;
  ok = fieldErr("ah", $("ah").value.trim().length > 80 ? "Keep the hospital name under 80 characters." : "") && ok; ok = fieldErr("au", u < 1 || u > 20 ? "Enter units between 1 and 20." : "") && ok;
  if (!ok) return;
  await busy($("apost"), async () => { try { await A.postAnn({ g: $("ag").value, area: $("aa").value, hospital: $("ah").value.trim(), units: u, urgency: $("ay").value, note: $("an").value }); $("an").value = ""; $("ah").value = ""; toast("Emergency request sent. Matching donors nearby are notified."); } catch (x) { er(x); } });
}
async function onNews(e) {
  const c = e.target.closest("[data-ncat]"), all = e.target.closest("#nall"), rf = e.target.closest("#nref");
  if (c) { NW.cat = c.dataset.ncat; NW.all = false; renderNews(S.news); const on = $("ntabs").querySelector(".on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest", inline: "center" }); }
  else if (all) { NW.all = !NW.all; renderNews(S.news); if (!NW.all) $("newsgrid").scrollIntoView({ block: "center", behavior: "smooth" }); }
  else if (rf && !NW.busy) {
    NW.busy = true; renderNews(S.news);
    try { const r = await A.refreshNews(); toast(r.cooldown ? "News was refreshed a moment ago. Try again in a couple of minutes." : r.added ? r.added + " new article" + (r.added > 1 ? "s" : "") + " added." : "No new articles right now. You are up to date."); }
    catch (x) { er(x); } finally { NW.busy = false; renderNews(S.news); }
  }
}
async function saveProfile() {
  const name = $("pn").value.trim(), em = $("pe").value.trim(), donor = $("pd").checked, dn = Math.floor(+$("pdn").value); let ok = true;
  ok = fieldErr("pn", name ? "" : "Please enter your name.") && ok; ok = fieldErr("pe", em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) ? "Enter a valid email or leave it empty." : "") && ok;
  ok = fieldErr("pg", donor && !$("pg").value ? "Choose your blood group to register as a donor." : "") && ok; ok = fieldErr("pdn", !(dn >= 0 && dn <= 500) ? "Enter a number between 0 and 500." : "") && ok;
  const age = Math.floor(+$("pag").value), kg = +$("pkg").value;
  ok = fieldErr("pag", donor && !(age >= 10 && age <= 100) ? "Enter your age to register as a donor." : "") && ok; ok = fieldErr("pkg", donor && !(kg >= 20 && kg <= 250) ? "Enter your weight in kg." : "") && ok;
  if (!ok) { toast("Please fix the highlighted fields.", true); return; }
  const b = { name, email: em, area: $("pa").value, last: $("pl").value, donor, donations: dn }; if (age > 0 && kg > 0) b.el = { age, kg, ill: $("pq1").checked, tat: $("pq2").checked, med: $("pq3").checked }; if ($("pg").value) b.g = $("pg").value;
  await busy($("psave"), async () => { try { await A.saveProfile(b); if (donor && A.pushSetup && "Notification" in window && Notification.permission === "default") A.pushSetup(true).catch(() => {}); toast(donor && b.el && elWhy(b.el) ? "Profile saved. You do not meet the donation requirements right now, so you are hidden from searches." : "Profile saved."); } catch (x) { er(x); } });
}
let delArm = false, delT;
async function delAccount(e) {
  const b = e.currentTarget;
  if (!delArm) { delArm = true; b.textContent = "Tap again to confirm"; clearTimeout(delT); delT = setTimeout(() => { delArm = false; b.textContent = "Delete"; }, 5000); return; }
  delArm = false; await busy(b, async () => { try { await A.deleteAccount(); } catch (x) { er(x); b.textContent = "Delete"; } });
}
async function recordDonation(b) {
  if (!donArm) { donArm = true; b.textContent = "Tap again to confirm"; clearTimeout(donT); donT = setTimeout(() => { donArm = false; if (S.me) renderProfile(S.me, S.me.verified); }, 4000); return; }
  donArm = false; await busy(b, async () => { try { await A.recordDonation(); toast("Donation recorded. Thank you."); } catch (x) { er(x); if (S.me) renderProfile(S.me, S.me.verified); } });
}
