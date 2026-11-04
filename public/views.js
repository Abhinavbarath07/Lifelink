/* LifeLink shared view helpers: pure functions returning HTML */
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ago = t => { const m = Math.floor((Date.now() - new Date(t)) / 6e4); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.floor(m / 60) + " h ago" : Math.floor(m / 1440) + " d ago"; };
const initials = n => String(n || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
const mn = g => String(g || "").replace("-", "\u2212");
const fmtDate = d => { if (!d) return "\u2014"; let x; if (d instanceof Date) x = d; else if (typeof d === "number" || /T/.test(String(d))) x = new Date(d); else { const p = String(d).slice(0, 10).split("-"); x = new Date(+p[0], +p[1] - 1, +p[2]); } return isNaN(x) ? "\u2014" : x.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); };
const fmtDT = d => { const x = new Date(d); return isNaN(x) ? "" : x.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); };
/* whole-blood interval: 90 days for men, 120 days for women */
const ivl = gn => gn === "Female" ? 120 : 90;
const nextOn = (last, gn) => { if (!last) return null; const p = String(last).slice(0, 10).split("-"); return new Date(+p[0], +p[1] - 1, +p[2] + ivl(gn)); };
const restUntil = (last, gn) => { const x = nextOn(last, gn); return x && x > new Date() ? x : null; };
const waitLeft = (last, gn) => { const x = restUntil(last, gn); if (!x) return 0; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.max(1, Math.round((x - t) / 864e5)); };
const COMPAT = { "A+": ["A+", "A-", "O+", "O-"], "A-": ["A-", "O-"], "B+": ["B+", "B-", "O+", "O-"], "B-": ["B-", "O-"], "O+": ["O+", "O-"], "O-": ["O-"], "AB+": ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"], "AB-": ["A-", "B-", "AB-", "O-"] };
const GROUPS = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];
const IC = {
  drop: '<path d="M12 3c3.6 4.6 6 7.8 6 11a6 6 0 01-12 0c0-3.2 2.4-6.4 6-11z"/>', heart: '<path d="M12 20s-7-4.6-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.4-7 10-7 10z"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>', shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>', star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', inbox: '<path d="M4 13l2-8h12l2 8v6H4z"/><path d="M4 13h5l1 2h4l1-2h5"/>', alert: '<path d="M4 10v4h3l8 4V6L7 10z"/><path d="M19 9a4 4 0 010 6"/>',
  cross: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>', people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 5a3.2 3.2 0 010 6M18 14c2.2.6 3.5 2.6 3.5 5"/>', check: '<path d="M5 12.5l4.2 4.2L19 7"/>'
};
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
const empty = (k, t, b) => `<div class="empty"><span class="ei">${svg(k)}</span><p>${t}</p>${b || ""}</div>`;
const skel = n => Array.from({ length: n }, () => '<div class="skl"></div>').join("");
const gb = g => `<span class="gb">${esc(mn(g) || "\u2013")}</span>`;
const vtag = v => v ? ' <span class="vf" title="Verified donor" aria-label="Verified donor"><svg viewBox="0 0 24 24">' + IC.check + '</svg></span>' : "";
const st = (c, t) => `<span class="st ${c}">${t}</span>`;
const btn = (a, label, cls = "", dis = "") => `<button class="btn sm ${cls}" ${a} ${dis}>${label}</button>`;
const repBtn = (kind, id, name, ref) => `<button class="lk" data-rep="${kind}" data-tid="${esc(id)}" data-tn="${esc(name)}"${ref ? ` data-ref="${esc(ref)}"` : ""}>Report</button>`;
const urg = u => `<span class="urg ${u === "Critical" ? "cr" : u === "Planned" ? "pl" : "ur"}">${esc(u || "Urgent")}</span>`;
const dl = r => `<dl class="rd"><div><dt>Blood group</dt><dd>${esc(mn(r.g))}</dd></div><div><dt>Units required</dt><dd>${r.units || 1}</dd></div><div><dt>Urgency</dt><dd>${urg(r.urgency)}</dd></div><div><dt>Posted</dt><dd>${fmtDate(r.ts)}</dd></div></dl>`;
/* verification: kept separate from account creation */
const vState = (verified, donor) => verified ? { k: "ok", t: "Verified Donor", d: "An admin has verified your profile. Other members see a verified mark next to your name." } : donor ? { k: "wn", t: "Pending Verification", d: "Your donor profile is waiting for review by an administrator. You will be notified when it is verified." } : { k: "no", t: "Verification Required", d: "Register as a donor in your profile to request verification." };
function vDonor(d, requested) {
  const sub = esc(d.area) + ", " + esc(d.district) + " \u00b7 " + d.km.toFixed(1) + " km away", age = d.age ? "Age " + d.age + " \u00b7 " : "";
  const nx = !d.av && d.wait ? `<div class="s">Next eligible: ${fmtDate(d.next)} (${d.wait} day${d.wait === 1 ? "" : "s"} left)</div>` : "";
  return `<div class="row">${gb(d.g)}<div class="grow"><div class="t"><b>${esc(d.name)}</b>${vtag(d.verified)}</div><div class="s">${age}${sub}</div>${nx}</div>${st("", d.av ? "Available" : "Not Available")}<div class="ra">${btn(`data-ask="${esc(d.id)}"`, requested ? "Requested" : d.av ? "Send Request" : "Not available", "", requested || !d.av ? "disabled" : "")}${repBtn("donor", d.id, d.name)}</div></div>`;
}
function vReq(r, dir) {
  const who = dir === "in" ? r.fromName : r.toName;
  const s = r.status === "pending" ? st("wn", "Pending") : r.status === "accepted" ? st("ok", "Accepted") : r.status === "expired" ? st("no", "No reply") : st("no", "Rejected");
  const when = `<p class="rc s">Request date: ${fmtDate(r.ts)}${r.status === "accepted" && r.respAt ? " \u00b7 Accepted on " + fmtDate(r.respAt) : ""}</p>`;
  const contact = when + (r.status === "accepted" && r.phone ? `<p class="rc">Contact number: <b>${esc(r.phone)}</b> <a class="btn sm" href="tel:${esc(String(r.phone).replace(/[^\d+]/g, ""))}">${dir === "in" ? "Contact Recipient" : "Contact Donor"}</a></p>` : r.status === "expired" && dir !== "in" ? '<p class="rc">No reply in 10 minutes, so the next donor was asked automatically.</p>' : "");
  const acts = dir === "in" ? (r.status === "pending" ? `<div class="ra l">${btn(`data-acc="${esc(r.id)}"`, "Accept", "ok")}${btn(`data-dec="${esc(r.id)}"`, "Reject", "ghost")}</div>` : "") : (r.canNext ? `<div class="ra l">${btn(`data-next="${esc(r.id)}"`, "Ask next donor")}</div>` : "");
  return `<article class="req"><header>${gb(r.g)}<div class="grow"><b>${esc(r.hospital || "Hospital not specified")}</b><span class="s">${dir === "in" ? "Requested by" : "Sent to"} ${esc(who)} \u00b7 ${esc(r.area)}${r.district ? ", " + esc(r.district) : ""}</span></div>${s}</header>${dl(r)}${contact}${acts}</article>`;
}
function vAnn(a) {
  const tail = a.mine ? `<div class="s">${a.responders.length} responder${a.responders.length === 1 ? "" : "s"}</div>${a.responders.length ? `<div class="rs">${a.responders.map(x => `<div><span><b>${esc(x.name)}</b> · ${esc(mn(x.g))} · ${esc(x.area)}</span><b>${esc(x.phone)}</b></div>`).join("")}</div>` : ""}<div class="ra l">${a.resolved ? "" : btn(`data-done="${esc(a.id)}"`, "Mark fulfilled", "ghost")}${btn(`data-del="${esc(a.id)}"`, "Delete", "ghost")}</div>`
    : `<div class="ra l">${a.canHelp ? (a.helped ? st("ok", "You offered to help") : btn(`data-help="${esc(a.id)}"`, "I can help", "ok")) : ""}<span class="s">${a.contact ? "Contact: " + esc(a.contact) : "The poster's number is shared once you offer to help."}</span>${repBtn("announcement", a.authorId, a.fromName, a.id)}</div>`;
  return `<article class="req ann${a.resolved ? " done" : ""}"><header>${gb(a.g)}<div class="grow"><b>${esc(a.hospital || "Emergency blood request")}</b><span class="s">Posted by ${esc(a.fromName)} · ${esc(a.area)}, ${esc(a.district)} · ${ago(a.ts)}</span></div>${a.resolved ? st("ok", "Fulfilled") : st("er", "Open")}</header>${dl(a)}${a.note ? `<p class="rc">${esc(a.note)}</p>` : ""}${tail}</article>`;
}
/* daily tip */
let tipOffset = 0; try { tipOffset = +sessionStorage.getItem("ll_tip") || 0; } catch (e) {}
const TIPS = [
 ["Hydration", "Sip water through the day and carry a bottle with you. Staying hydrated helps you feel better before and after donating blood."], ["Nutrition", "Add iron-rich foods to your meals: spinach, lentils, beans, dates, ragi, jaggery and eggs are good everyday choices."],
 ["Nutrition", "Have lemon, amla or an orange with iron-rich meals. Vitamin C helps your body absorb the iron."], ["Nutrition", "Try not to drink tea or coffee right with meals. They can reduce how much iron your body absorbs."],
 ["Rest", "Aim for 7 to 8 hours of sleep. A rested body recovers faster and feels steadier."], ["Before donating", "Eat a proper meal and drink plenty of water before you donate. Avoid donating on an empty stomach."],
 ["After donating", "Rest for 10 to 15 minutes after donating, have a snack and extra fluids, and avoid heavy lifting for the rest of the day."], ["After donating", "Skip alcohol for 24 hours after donating and drink more water than usual."],
 ["Before donating", "Feeling unwell, feverish or very tired? Skip donating for now and switch yourself to unavailable in LifeLink."], ["Movement", "A 20 to 30 minute walk each day is good for your heart, mood and sleep."],
 ["Movement", "Stand up and stretch for a minute every hour if you sit for long periods."], ["Hydration", "In Chennai's heat, buttermilk, coconut water and lemon water help replace what you lose through sweat."],
 ["Nutrition", "Fill half your plate with vegetables and add some fruit every day."], ["Nutrition", "Include protein at every meal: dal, eggs, paneer, curd, fish or sprouts."],
 ["Nutrition", "Choose fruit or nuts over sugary snacks and drinks when you feel hungry between meals."], ["Nutrition", "Do not skip breakfast. It keeps your energy steady through the morning."],
 ["Rest", "Put screens away 30 minutes before bed to fall asleep more easily."], ["Mind", "Take five slow, deep breaths when you feel stressed. It takes under a minute."],
 ["Movement", "Spend 15 minutes in morning sunlight when you can. It supports vitamin D."], ["Habits", "Wash your hands with soap before meals and after being outside."],
 ["Habits", "Wash fruits and vegetables well before eating them."], ["Habits", "Book a general health check-up once a year, even when you feel fine."],
 ["Using LifeLink", "Know your blood group by heart and keep it in your phone. It is useful in any emergency."], ["Using LifeLink", "After you donate, record it in your profile. LifeLink then hides you for 90 days so alerts stay accurate."],
 ["Using LifeLink", "Keep notifications on so you can respond quickly when someone near you needs your blood."], ["Using LifeLink", "Invite one friend to register as a donor. A bigger network means faster help for everyone."],
 ["Hydration", "Your urine colour is a simple guide: pale yellow usually means you are drinking enough."], ["Rest", "Keep a regular sleep and wake time, even on weekends, to feel more rested."],
 ["Mind", "Take a short break from your phone and spend a few minutes outdoors or with someone you like."], ["Habits", "Brush twice a day and visit a dentist once a year."]
];
const TIPART = {
  Nutrition: '<path class="a2" d="M60 30c-10-8-30-2-30 18 0 20 12 34 30 34s30-14 30-34c0-20-20-26-30-18z"/><path class="a1" d="M60 30c-10-8-30-2-30 18 0 8 2 15 6 21 8-4 18-18 24-39z"/><path class="a1" d="M60 30c0-9 5-15 14-18-1 9-5 15-14 18z"/><circle class="a3" cx="96" cy="22" r="3"/><circle class="a3" cx="22" cy="20" r="2.4"/>',
  Hydration: '<path class="a2" d="M38 18h44l-5 58a8 8 0 01-8 7H51a8 8 0 01-8-7z"/><path class="a1" d="M41 46h38l-2.6 30a8 8 0 01-8 7H51a8 8 0 01-8-7z"/><path class="a3" d="M96 28c4 6 6 9 6 12a6 6 0 01-12 0c0-3 2-6 6-12z"/><path class="a3" d="M20 50c3 5 5 7 5 10a5 5 0 01-10 0c0-3 2-5 5-10z"/>',
  Movement: '<circle class="a1" cx="74" cy="20" r="9"/><path class="s1" d="M70 34L58 58l16 10-4 18M68 44l-18 6M72 42l16 10M58 58L44 66l-10 14"/><path class="a3" d="M18 30h14M12 40h12M16 50h10" stroke-width="3" stroke-linecap="round"/>',
  Rest: '<path class="a1" d="M70 14a34 34 0 1 0 28 54A28 28 0 0 1 70 14z"/><path class="a3" d="M92 22l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM26 24l1.5 4.5L32 30l-4.5 1.5L26 36l-1.5-4.5L20 30l4.5-1.5z"/><circle class="a3" cx="100" cy="46" r="2.4"/>',
  Mind: '<ellipse class="a2" cx="60" cy="52" rx="11" ry="28" transform="rotate(-42 60 78)"/><ellipse class="a2" cx="60" cy="52" rx="11" ry="28" transform="rotate(42 60 78)"/><ellipse class="a1" cx="60" cy="50" rx="12" ry="30"/><path class="s1" d="M28 82q32 10 64 0" /><circle class="a3" cx="96" cy="20" r="6"/>',
  Habits: '<circle class="a2" cx="46" cy="52" r="26"/><circle class="a3" cx="86" cy="34" r="12"/><circle class="a3" cx="92" cy="72" r="7"/><path class="s1" d="M34 52l9 10 18-20"/>',
  "Before donating": '<path class="a1" d="M60 10c17 21 28 35 28 51a28 28 0 01-56 0c0-16 11-30 28-51z"/><path d="M60 42v26M47 55h26" stroke="#fff" stroke-width="7" stroke-linecap="round"/><circle class="a3" cx="100" cy="24" r="3"/><circle class="a3" cx="20" cy="30" r="2.4"/>',
  "Using LifeLink": '<rect class="a2" x="38" y="10" width="44" height="76" rx="9"/><path class="a1" d="M60 30c8 10 13 17 13 25a13 13 0 01-26 0c0-8 5-15 13-25z"/><path class="s1" d="M90 30q10 8 0 16M96 24q16 14 0 28"/>'
};
function tipCard() {
  const d = Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5), t = TIPS[(d + tipOffset) % TIPS.length];
  return `<div class="tipc" title="General wellness advice, not medical advice"><div class="tipart" aria-hidden="true"><svg viewBox="0 0 120 96">${TIPART[t[0]] || TIPART.Habits}</svg></div><div class="tx"><span class="eyebrow">Daily tip \u00b7 ${esc(t[0])}</span><p>${esc(t[1])}</p><button class="lk" data-tip="1">Another tip \u2192</button></div></div>`;
}
function nextTip() { tipOffset++; try { sessionStorage.setItem("ll_tip", tipOffset); } catch (e) {} $("tip").innerHTML = tipCard(); }
function elWhy(e) { if (!e) return ""; if (e.age < 18 || e.age > 65) return "donors must be 18 to 65 years old."; if (e.kg < 50) return "donors must weigh at least 50 kg."; if (e.ill) return "wait until you have fully recovered from your recent illness (at least 14 days)."; if (e.tat) return "wait 6 months after a tattoo or piercing."; if (e.med) return "wait until your antibiotics are finished, or 6 months after surgery."; return ""; }
/* home */
function renderHome(me, verified) {
  const h = new Date().getHours(), greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening", donor = !!(me.donor && me.g), rest = donor ? restUntil(me.last, me.gn) : null, n = me.donations || 0, vs = vState(verified, donor);
  $("hhead").textContent = greet + ", " + String(me.name).split(" ")[0];
  const avText = !donor ? "Not registered as a donor" : elWhy(me.el) ? "Not eligible right now" : rest ? "Resting until " + fmtDate(rest) : me.av ? "Currently available" : "Currently unavailable", avOn = donor && me.av && !rest && !elWhy(me.el);
  $("hchips").innerHTML = (me.g ? `<span class="gbig">${esc(mn(me.g))}</span>` : "") + `<span class="vl ${vs.k}">${svg(verified ? "check" : "shield")}${vs.t}</span><span class="av2 ${avOn ? "on" : ""}"><i></i>${avOn ? "Available" : donor && rest ? "Resting" : "Unavailable"}</span>`;
  const cell = (ic, big, lab) => `<div class="cl"><span class="ci">${svg(ic)}</span><div><b>${big}</b><span>${lab}</span></div></div>`;
  $("dcard").innerHTML = cell("drop", esc(mn(me.g) || "\u2014"), "Blood group") + cell("shield", verified ? "Verified" : donor ? "Pending" : "Required", "Donor status") + cell("cal", fmtDate(me.last), "Last donation") + cell("heart", n, "Total donations");
  $("hblood").innerHTML = '<div class="ph"><h3>Blood compatibility</h3></div>' + (me.g
    ? `<div class="bgi"><div class="bgd"><span>YOUR BLOOD GROUP</span><b>${esc(mn(me.g))}</b></div><div class="bgl2"><p>Can donate to</p><div class="cc">${GROUPS.filter(x => COMPAT[x].includes(me.g)).map(x => `<span class="d">${esc(mn(x))}</span>`).join("")}</div><p>Can receive from</p><div class="cc">${COMPAT[me.g].map(x => `<span class="r">${esc(mn(x))}</span>`).join("")}</div></div></div>`
    : empty("drop", "Add your blood group in your profile to see who you can donate to and receive from.", btn('data-tab="prof"', "Open profile")));
  document.querySelectorAll(".avs").forEach(e => e.textContent = avText);
  document.querySelectorAll(".avc").forEach(e => { e.checked = !!me.av; e.disabled = !donor; });
  { const w = waitLeft(me.last, me.gn), nx = restUntil(me.last, me.gn), e = $("avst");
    if (e) e.innerHTML = '<b style="font-size:15px;color:var(--ink)">' + (w ? "NOT AVAILABLE" : "AVAILABLE") + "</b><br>" + (me.last ? "Last donation: " + fmtDate(me.last) + "<br>" : "No donation recorded yet.<br>") + (w ? "Waiting days left: " + w + "<br>Next eligible donation date: " + fmtDate(nx) + "<br>" : "") + "Whole-blood interval: " + ivl(me.gn) + " days (" + (me.gn === "Female" ? "female" : "male") + " donors). Final medical eligibility is confirmed by the blood bank."; }
  const hv = $("wrole"); if (hv) hv.textContent = donor ? "Donor" : "Member";
}
/* profile: donation history + verification */
function renderProfile(me, verified) {
  const donor = !!(me.donor && me.g), vs = vState(verified, donor), n = me.donations || 0;
  $("vbox").innerHTML = `<div class="vrow"><span class="vl ${vs.k}">${svg(verified ? "check" : "shield")}${vs.t}</span></div><p class="s">${vs.d}</p>`;
  { const ew = elWhy(me.el), es = $("elst"); if (es) { es.hidden = !(donor && me.el); es.className = "elst" + (ew ? " no" : ""); es.textContent = ew ? "Not eligible to donate right now: " + ew + " You are hidden from searches until this changes." : "You meet the donation requirements and appear in searches."; } }
  const MS = [1, 5, 10, 25, 50], next = MS.find(m => m > n) || n, pct = Math.min(100, Math.round(n / next * 100)), left = next - n;
  const B = [["First donation", 1, "drop"], ["Life saver", 3, "heart"], ["Regular donor", 5, "star"]];
  const hist = (me.activity || []).filter(a => a.type === "donation");
  $("phist").innerHTML = `<div class="jt"><b>${n} donation${n === 1 ? "" : "s"}</b><span>${left > 0 ? left + " more to reach " + next : "Milestone reached"}</span></div><div class="pg"><u style="width:${pct}%"></u></div><div class="bdg">${B.map(b => `<span class="bd1 ${n >= b[1] ? "on" : ""}">${svg(n >= b[1] ? b[2] : "lock")}${b[0]}</span>`).join("")}</div>`
    + (hist.length ? `<ul class="hl">${hist.slice(0, 6).map(a => `<li><span>${esc(a.text)}</span><time>${fmtDate(a.at)}</time></li>`).join("")}</ul>` : `<p class="s" style="margin-top:12px">${n ? "Your earlier donations were added to your total manually." : "No donations recorded yet."}</p>`)
    + (donor ? `<button class="btn sm ghost" data-donated="1" style="margin-top:14px">Record a donation</button>` : "");
}
function vBell(items) {
  return `<div class="bph"><span>Notifications</span><button class="lk" data-readall="1">Mark all read</button></div>` + (items.length ? items.map(i => `<button class="bi ${i.unread ? "" : "rd"}" data-tab="${i.tab}"><i></i><div><b>${esc(i.title)}</b><span>${esc(i.body)}</span></div></button>`).join("") : '<div class="empty" style="padding:22px"><p>You are all caught up.</p></div>');
}
/* news: only articles returned by the configured source are ever shown */
const NCATS = [["latest", "Latest News"], ["india", "India"], ["world", "World"], ["donors", "Blood Donors"], ["camps", "Blood Donation Camps"], ["research", "Research & Technology"], ["awareness", "Awareness & Events"]];
const NW = { cat: "latest", all: false, busy: false };
const nCats = a => Array.isArray(a.cats) && a.cats.length ? a.cats : ["latest", a.country === "India" ? "india" : "world"];
const nCard = a => `<a class="nc" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer"><div class="nimg">${a.image && /^https:\/\//.test(a.image) ? `<img src="${esc(a.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : svg("drop")}${a.official ? '<span class="nbadge">Official</span>' : a.urgent ? '<span class="nbadge u">Urgent</span>' : ""}</div><div class="nb"><div class="nmeta"><span class="nsrc">${esc(a.source || "News")}</span>${a.country ? `<span class="nloc">${esc(a.country)}</span>` : ""}</div><b>${esc(a.title)}</b>${a.summary ? `<p>${esc(a.summary)}</p>` : ""}<time class="ndate" datetime="${esc(a.date)}">${fmtDate(a.date)}</time><span class="rl">Read Full Article →</span></div></a>`;
function renderNews(d) {
  const g = $("newsgrid"), m = $("newsmeta"), tb = $("ntabs"), mo = $("nmore"), rb = $("nref");
  if (rb) { rb.disabled = NW.busy; rb.textContent = NW.busy ? "Refreshing…" : "Refresh"; }
  if (d === undefined) { g.innerHTML = skel(3); tb.innerHTML = ""; mo.innerHTML = ""; return; }
  const all = d && d.articles ? d.articles.filter(a => a && a.title && /^https?:\/\//.test(a.url || "") && !isNaN(new Date(a.date))) : [];
  if (!all.length) { m.textContent = ""; tb.innerHTML = ""; mo.innerHTML = ""; g.className = "ng"; g.innerHTML = `<div class="newsempty">${svg("inbox")}<p>No news articles are available right now. Tap Refresh, or check back later.</p></div>`; return; }
  m.textContent = (d.stale ? "Showing saved articles · " : "") + "Last updated: " + fmtDT(d.updatedAt);
  const cnt = k => all.filter(a => nCats(a).includes(k)).length;
  NW.cat = "latest";
  const list = all.filter(a => nCats(a).includes(NW.cat)), shown = NW.all ? list.slice(0, 36) : list.slice(0, 5);
  g.className = "ng" + (NW.all ? " all" : "");
  g.innerHTML = shown.length ? shown.map(nCard).join("") : `<div class="newsempty">${svg("inbox")}<p>No recent articles in this category. Try another category or tap Refresh.</p></div>`;
  g.querySelectorAll("img").forEach(i => i.addEventListener("error", () => { const p = i.parentNode; i.remove(); p.insertAdjacentHTML("afterbegin", svg("drop")); }));
  mo.innerHTML = list.length > 5 ? `<button class="btn sm ghost" id="nall" type="button">${NW.all ? "Show fewer" : "View All News (" + list.length + ")"}</button>` : "";
}
/* footer information dialogs */
const INFO = {
  guide: ["Blood donation guide", "<p>Blood donation rules vary by country and blood bank, so always follow the advice of the centre where you donate.</p><ul><li>Donate only at a licensed blood bank, hospital or organised camp.</li><li>Eat a proper meal and drink water before donating.</li><li>Rest afterwards, drink extra fluids and avoid heavy exercise that day.</li><li>LifeLink hides you for 90 days after a recorded donation. Your blood bank may use a different interval.</li></ul>"],
  safety: ["Safety information", "<p>LifeLink connects donors and people who need blood. It does not screen anyone medically.</p><ul><li>Arrange donations through a hospital or licensed blood bank.</li><li>Never share bank, card or one-time-password details.</li><li>Report anything suspicious using the Report button.</li><li>Verified marks show that an administrator reviewed a profile, not that a person is medically fit to donate.</li></ul>"],
  faq: ["Frequently asked questions", "<h4>What does Verified Donor mean?</h4><p>An administrator reviewed the donor profile. It is separate from creating an account.</p><h4>Who can see my phone number?</h4><p>Only a person you accept a request from, or an announcer you chose to help.</p><h4>How often can I donate?</h4><p>LifeLink hides you for 90 days after a recorded donation. Follow your blood bank's advice.</p><h4>What if I feel unwell?</h4><p>Switch your availability off and do not donate until you have recovered.</p>"],
  support: ["Support", "<p>For help with your account or to report a problem, contact the administrators of your LifeLink community. You can also use the Report button on a profile or request.</p>"],
  emergency: ["Emergency information", "<p><b>In a medical emergency, call your local emergency number (112 in India) or go to the nearest hospital.</b></p><p>LifeLink is a community tool for finding willing donors. It is not an emergency service and cannot guarantee a response.</p>"],
  privacy: ["Privacy policy", "<p>This is a template. Replace it with your organisation's policy before launch.</p><p>LifeLink stores your name, mobile number, area, blood group and donation dates to connect donors and requesters. Phone numbers are shown only after a donor accepts a request or offers to help. Email, if provided, is never shown to other members.</p>"],
  terms: ["Terms of service", "<p>This is a template. Replace it with your organisation's terms before launch.</p><p>LifeLink facilitates connections between donors and people who need blood. It does not provide medical advice, screening or emergency services.</p>"]
};
