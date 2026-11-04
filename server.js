require("dns").setServers(["8.8.8.8", "1.1.1.1"])
require("dotenv").config();
const express = require("express"), http = require("http"), crypto = require("crypto");
const mongoose = require("mongoose"), jwt = require("jsonwebtoken"), helmet = require("helmet");
const rateLimit = require("express-rate-limit"), cookieParser = require("cookie-parser"), cookie = require("cookie");
const { Server } = require("socket.io");
const webpush = require("web-push");
const { AREAS, DISTRICTS } = require("./areas");

const { PORT = 3000, MONGO_URI = "mongodb://127.0.0.1:27017/lifelink", JWT_SECRET, NODE_ENV } = process.env;
if (!JWT_SECRET) { console.error("Set JWT_SECRET in .env"); process.exit(1); }
const PROD = NODE_ENV === "production";
const ADMINS = (process.env.ADMIN_PHONES || "").split(",").map(s => s.trim()).filter(Boolean);
const G = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];
// recipient group -> donor groups that can give to it
const C = { "A+": ["A+", "A-", "O+", "O-"], "A-": ["A-", "O-"], "B+": ["B+", "B-", "O+", "O-"], "B-": ["B-", "O-"], "O+": ["O+", "O-"], "O-": ["O-"], "AB+": G, "AB-": ["A-", "B-", "AB-", "O-"] };
const DAY = 864e5;
/* whole-blood interval: 90 days for men, 120 days for women */
const ivl = u => u && u.gn === "Female" ? 120 : 90;
const nextOn = u => u && u.last ? new Date(+new Date(u.last) + ivl(u) * DAY) : null;
const waitDays = u => { const n = nextOn(u); return n && n > new Date() ? Math.max(1, Math.ceil((n - Date.now()) / DAY)) : 0; };
const todayIST = () => new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()));
const ageOf = d => { if (!d) return null; const n = new Date(), b = new Date(d); let a = n.getUTCFullYear() - b.getUTCFullYear(); if (n.getUTCMonth() < b.getUTCMonth() || (n.getUTCMonth() === b.getUTCMonth() && n.getUTCDate() < b.getUTCDate())) a--; return a; };
const fmtD = d => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
/* Mongo filter for "interval completed" (used for counts) */
const intervalOk = () => ({ $or: [{ last: null }, { gn: "Female", last: { $lte: new Date(Date.now() - 120 * DAY) } }, { gn: { $ne: "Female" }, last: { $lte: new Date(Date.now() - 90 * DAY) } }] });

/* ---------- models ---------- */
const { Schema, Types } = mongoose;
const User = mongoose.model("User", new Schema({
  phone: { type: String, unique: true, required: true },
  name: String, email: String, g: String, area: String, district: String, gn: String, dob: Date, hist: [Date],
  push: [{ endpoint: String, keys: { p256dh: String, auth: String }, _id: false }],
  donations: { type: Number, default: 0 },
  el: { age: Number, kg: Number, ill: Boolean, tat: Boolean, med: Boolean, ok: Boolean },
  activity: [{ kind: String, text: String, at: { type: Date, default: Date.now }, _id: false }],
  loc: { type: { type: String, enum: ["Point"] }, coordinates: [Number] },
  last: Date, donor: { type: Boolean, default: false }, av: { type: Boolean, default: true },
  role: { type: String, default: "user" }, verified: { type: Boolean, default: true }, blocked: { type: Boolean, default: false }
}, { timestamps: true }).index({ loc: "2dsphere" }));
const Request = mongoose.model("Request", new Schema({
  from: { type: Types.ObjectId, ref: "User", index: true }, to: { type: Types.ObjectId, ref: "User", index: true },
  batch: Types.ObjectId, g: String, area: String, district: String, hospital: String, units: Number, urgency: String, escalated: Boolean, auto: Boolean,
  status: { type: String, default: "pending" }, respondedAt: Date
}, { timestamps: true }));
const Announcement = mongoose.model("Announcement", new Schema({
  from: { type: Types.ObjectId, ref: "User", index: true }, g: String, area: String, district: String, note: String, hospital: String, units: Number, urgency: String,
  resolved: { type: Boolean, default: false }, responders: [{ user: { type: Types.ObjectId, ref: "User" }, at: { type: Date, default: Date.now }, _id: false }]
}, { timestamps: true }));
const AdminLog = mongoose.model("AdminLog", new Schema({ admin: Types.ObjectId, adminName: String, action: String, target: Types.ObjectId, targetName: String, detail: String }, { timestamps: true }).index({ createdAt: -1 }));
const Report = mongoose.model("Report", new Schema({
  by: { type: Types.ObjectId, ref: "User" }, target: { type: Types.ObjectId, ref: "User" }, kind: String, ref: String, reason: String
}, { timestamps: true }));

/* ---------- helpers ---------- */
const normPhone = p => { p = String(p || "").replace(/[\s-]/g, ""); if (/^\d{10}$/.test(p)) p = "+91" + p; return /^\+\d{10,14}$/.test(p) ? p : null; };
const eligible = u => !!u && u.donor && !waitDays(u) && !(u.el && u.el.ok === false);
const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);
const extras = b => ({ hospital: String(b.hospital || "").trim().slice(0, 80), units: Math.min(20, Math.max(1, parseInt(b.units, 10) || 1)), urgency: ["Critical", "Urgent", "Planned"].includes(b.urgency) ? b.urgency : "Urgent" });
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const self = u => ({ id: u._id, phone: u.phone, name: u.name, email: u.email, g: u.g, area: u.area, district: u.district, last: u.last, donor: u.donor, av: u.av, role: u.role, verified: true, gn: u.gn || "", hist: (u.hist || []).slice(0, 30), donations: u.donations || 0, el: u.el && u.el.age ? { age: u.el.age, kg: u.el.kg, ill: !!u.el.ill, tat: !!u.el.tat, med: !!u.el.med, ok: u.el.ok !== false } : null, activity: (u.activity || []).map(a => ({ type: a.kind, text: a.text, at: a.at })) });
const logAct = (u, kind, text) => { u.activity.unshift({ kind, text, at: new Date() }); if (u.activity.length > 20) u.activity.length = 20; };
/* ---------- app ---------- */
const app = express(), server = http.createServer(app), io = new Server(server);
app.set("trust proxy", 1);
/* Vercel runs the app as a serverless function: no listen(), no timers, and background work must be registered with waitUntil */
const ON_VERCEL = !!process.env.VERCEL;
const waitUntil = p => { try { const c = globalThis[Symbol.for("@vercel/request-context")], w = c && c.get && c.get().waitUntil; if (w) w(p); } catch (e) {} };
const later = p => { const q = Promise.resolve(p).catch(e => console.error("background:", e.message)); waitUntil(q); return q; };
const push = (ids, payload) => later(pushNow(ids, payload));
const CSP = { useDefaults: true, directives: { "img-src": ["'self'", "data:", "https:"], ...(PROD ? {} : { "upgrade-insecure-requests": null }) } };
app.use(helmet({ contentSecurityPolicy: CSP })); app.use(express.json({ limit: "20kb" })); app.use(cookieParser());
const PUBLIC_DIR = require("path").join(__dirname, "public");
app.use(express.static(PUBLIC_DIR));
app.get("/", (req, res, next) => res.sendFile(require("path").join(PUBLIC_DIR, "index.html"), e => e && next()));
app.get("/socket.io/socket.io.js", (req, res, next) => process.env.VERCEL ? res.type("js").send("/* realtime is off on Vercel; the app checks every 20 seconds */") : next());
if (ON_VERCEL) app.use((req, res, next) => dbReady().then(() => next(), e => { console.error("db:", e.message); res.status(503).json({ error: "Database unavailable. Please try again." }); }));
/* scheduled work: Vercel Cron (daily) or a free pinger such as cron-job.org every minute. Needs CRON_SECRET. Placed before the rate limiter. */
app.all("/api/cron/tick", wrap(async (req, res) => {
  const key = process.env.CRON_SECRET || "", given = String(req.headers.authorization || "").replace(/^Bearer /, "") || String(req.query.key || "");
  if (!key || given.length !== key.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key))) return res.status(401).json({ error: "Unauthorized" });
  await autoAsk(); if (Date.now() - newsCache.at > NEWS_EVERY) await refreshNews();
  res.json({ ok: true, news: newsCache.articles.length });
}));
app.use("/api", rateLimit({ windowMs: 15 * 60e3, max: 400 }));
app.use("/api/auth", rateLimit({ windowMs: 3600e3, max: 60 }));
const emit = (id, ev, d) => io.to("u:" + id).emit(ev, d || {});
/* Web Push (background notifications). Needs VAPID keys: npx web-push generate-vapid-keys */
const VAPID = process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY;
if (VAPID) webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
async function pushNow(ids, payload) {
  if (!VAPID || !ids.length) return;
  const users = await User.find({ _id: { $in: ids }, "push.0": { $exists: true } }).select("push"), body = JSON.stringify(payload);
  await Promise.all(users.flatMap(u => u.push.map(async s => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }, body); }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await User.updateOne({ _id: u._id }, { $pull: { push: { endpoint: s.endpoint } } }); }
  })));
}

const auth = wrap(async (req, res, next) => {
  let id; try { id = jwt.verify(req.cookies.tok || "", JWT_SECRET).id; } catch { return bad(res, "Please sign in", 401); }
  const u = await User.findById(id);
  if (!u) return bad(res, "Please sign in", 401);
  if (u.blocked) return res.status(403).json({ error: "Your account has been blocked by an admin.", blocked: true });
  req.user = u; next();
});
const profile = (req, res, next) => req.user.name && req.user.area ? next() : bad(res, "Complete your account first", 409);
const logAdmin = (admin, action, target, detail) => later(AdminLog.create({ admin: admin._id, adminName: admin.name, action, target: target && target._id, targetName: target && target.name, detail }));
const adminOnly = (req, res, next) => req.user.role === "admin" ? next() : bad(res, "Admins only", 403);

/* ---------- auth ---------- */
app.get("/api/areas", (req, res) => res.json({ areas: AREAS, districts: DISTRICTS }));
const session = (res, u) => res.cookie("tok", jwt.sign({ id: u._id }, JWT_SECRET, { expiresIn: "30d" }), { httpOnly: true, sameSite: "lax", secure: PROD, maxAge: 30 * DAY });
/* sign in with the mobile number only (no OTP). Returns exists:false when the number is new, so the app shows Create account. */
app.post("/api/auth/login", wrap(async (req, res) => {
  const phone = normPhone(req.body.phone); if (!phone) return bad(res, "Enter a valid phone number");
  const u = await User.findOne({ phone }); if (!u) return res.json({ exists: false });
  if (ADMINS.includes(phone) && u.role !== "admin") { u.role = "admin"; await u.save(); }
  if (u.blocked) return res.status(403).json({ error: "Your account has been blocked by an admin.", blocked: true });
  session(res, u); res.json({ exists: true, user: self(u) });
}));
/* create account: name, gender, date of birth, mobile number, area, blood group, optional email. Members are verified automatically. */
app.post("/api/auth/signup", wrap(async (req, res) => {
  const b = req.body, phone = normPhone(b.phone); if (!phone) return bad(res, "Enter a valid phone number");
  const name = String(b.name || "").trim().slice(0, 60), a = AREAS[b.area], dob = new Date(b.dob), yrs = ageOf(dob);
  if (!name) return bad(res, "Please enter your name");
  if (!["Male", "Female"].includes(b.gender)) return bad(res, "Please choose your gender");
  if (isNaN(dob) || !(yrs >= 5 && yrs <= 110)) return bad(res, "Please enter your date of birth");
  if (!a) return bad(res, "Choose your area");
  if (!G.includes(b.g)) return bad(res, "Please choose your blood group");
  const em = String(b.email || "").trim().toLowerCase().slice(0, 120); if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return bad(res, "Enter a valid email or leave it empty");
  if (await User.findOne({ phone })) return bad(res, "This number already has an account. Go back and press Continue.", 409);
  const u = await User.create({ phone, name, email: em || undefined, gn: b.gender, dob, g: b.g, area: b.area, district: a[2], loc: { type: "Point", coordinates: [a[1], a[0]] }, donor: false, av: true, verified: true, role: ADMINS.includes(phone) ? "admin" : "user", activity: [{ kind: "profile", text: "Profile completed", at: new Date() }] });
  session(res, u); io.emit("donors:update"); res.json({ user: self(u) });
  later(tellAdmins(u, "registered"));
}));
/* account deletion (required by Google Play): removes the profile and everything linked to it */
app.delete("/api/me", auth, wrap(async (req, res) => {
  const id = req.user._id;
  await Promise.all([Request.deleteMany({ $or: [{ from: id }, { to: id }] }), Announcement.deleteMany({ from: id }), Announcement.updateMany({}, { $pull: { responders: { user: id } } }), Report.deleteMany({ $or: [{ by: id }, { target: id }] }), AdminLog.deleteMany({ target: id })]);
  await User.deleteOne({ _id: id });
  res.clearCookie("tok"); io.emit("donors:update"); res.json({ ok: true });
}));
app.post("/api/auth/logout", (req, res) => { res.clearCookie("tok"); res.json({ ok: true }); });

/* ---------- profile ---------- */
app.get("/api/me", auth, (req, res) => res.json(self(req.user)));
app.put("/api/me", auth, wrap(async (req, res) => {
  const b = req.body, u = req.user, firstName = !u.name, wasDonor = !!(u.donor && u.g);
  if (b.name !== undefined) { const n = String(b.name).trim().slice(0, 60); if (!n) return bad(res, "Enter your name"); u.name = n; }
  if (b.email !== undefined) { const e = String(b.email).trim().toLowerCase().slice(0, 120); if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return bad(res, "Enter a valid email or leave it empty"); u.email = e || undefined; }
  if (b.area !== undefined) { const a = AREAS[b.area]; if (!a) return bad(res, "Choose your area"); Object.assign(u, { area: b.area, district: a[2], loc: { type: "Point", coordinates: [a[1], a[0]] } }); }
  if (b.g !== undefined) { if (!G.includes(b.g)) return bad(res, "Choose a blood group"); u.g = b.g; }
  if (b.last !== undefined) { const l = b.last ? new Date(b.last) : null; if (l && (isNaN(l) || l > new Date())) return bad(res, "Last donation date is invalid"); if (l && (!u.last || +l !== +u.last)) u.hist = [l, ...(u.hist || []).filter(x => +x !== +l)].slice(0, 30); u.last = l; }
  if (b.gn !== undefined && !u.gn && ["Male", "Female"].includes(b.gn)) u.gn = b.gn;
  if (b.donor !== undefined) u.donor = !!b.donor;
  if (b.av !== undefined) u.av = !!b.av;
  if (b.donations !== undefined) { const n = Math.floor(+b.donations); if (!(n >= 0 && n <= 500)) return bad(res, "Donations must be between 0 and 500"); u.donations = n; }
  if (b.el) {
    const age = Math.floor(+b.el.age), kg = +b.el.kg;
    if (!(age >= 10 && age <= 100)) return bad(res, "Enter a valid age");
    if (!(kg >= 20 && kg <= 250)) return bad(res, "Enter a valid weight in kg");
    const e = { age, kg, ill: !!b.el.ill, tat: !!b.el.tat, med: !!b.el.med };
    e.ok = age >= 18 && age <= 65 && kg >= 50 && !e.ill && !e.tat && !e.med; // donors who fail are hidden from searches and auto-ask
    u.el = e;
  }
  if (u.donor && !(u.el && u.el.age)) return bad(res, "Complete the eligibility check to register as a donor");
  if (u.donor && !u.g) return bad(res, "Choose your blood group to register as a donor");
  if (!u.name || !u.area) return bad(res, "Enter your name and area");
  if (firstName && u.name && !(u.activity || []).some(a => a.kind === "profile" && a.text === "Profile completed")) logAct(u, "profile", "Profile completed");
  if (!wasDonor && u.donor && u.g) logAct(u, "profile", "Registered as a donor");
  await u.save(); io.emit("donors:update"); res.json(self(u));
  // tell admins when someone new registers or asks to be a donor, so they can verify
  if (firstName && u.name) later(tellAdmins(u, "registered"));
  else if (!wasDonor && u.donor && u.g) later(tellAdmins(u, "registered as a donor"));
}));
async function tellAdmins(u, what) {
  io.to("admins").emit("member:new", { name: u.name, area: u.area });
  const admins = await User.find({ role: "admin" }).select("_id");
  push(admins.map(a => a._id), { title: "New member to verify", body: `${u.name} (${u.area}) ${what}. Open Admin to verify.`, tag: "new" }).catch(() => {});
}
/* ---------- notifications ---------- */
app.get("/.well-known/assetlinks.json", (req, res) => res.sendFile(require("path").join(__dirname, "assetlinks.json"), e => { if (e) res.status(404).end(); })); // Play Store (TWA) ownership proof
app.get("/api/push/key", (req, res) => res.json({ key: VAPID ? process.env.VAPID_PUBLIC_KEY : null }));
app.post("/api/push/subscribe", auth, wrap(async (req, res) => {
  const s = req.body.subscription;
  if (!s || !s.endpoint || !s.keys || !s.keys.p256dh || !s.keys.auth || String(s.endpoint).length > 600) return bad(res, "Invalid subscription");
  await User.updateOne({ _id: req.user._id }, { $pull: { push: { endpoint: s.endpoint } } });
  await User.updateOne({ _id: req.user._id }, { $push: { push: { $each: [{ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }], $slice: -5 } } });
  res.json({ ok: true });
}));
app.patch("/api/me/availability", auth, profile, wrap(async (req, res) => {
  req.user.av = !!req.body.av; logAct(req.user, "availability", req.user.av ? "Availability set to available" : "Availability set to unavailable");
  await req.user.save(); io.emit("donors:update"); res.json(self(req.user));
}));
app.post("/api/me/donation", auth, profile, wrap(async (req, res) => {
  const u = req.user; if (!u.donor || !u.g) return bad(res, "Register as a donor first");
  const w = waitDays(u);
  if (w) return bad(res, `You cannot register a donation yet. You can donate again on ${fmtD(nextOn(u))} (${w} day${w === 1 ? "" : "s"} left). Whole-blood donors wait ${ivl(u)} days. Final medical eligibility is confirmed by the blood bank.`, 409);
  u.last = todayIST(); u.hist = [u.last, ...(u.hist || [])].slice(0, 30); u.donations = (u.donations || 0) + 1; logAct(u, "donation", "Donation recorded");
  await u.save(); io.emit("donors:update"); res.json(self(u));
}));

/* ---------- overview stats ---------- */
app.get("/api/stats", auth, profile, wrap(async (req, res) => {
  const base = { donor: true, blocked: { $ne: true }, g: { $exists: true } }, ok = intervalOk();
  const [donors, available, emergencies, ...per] = await Promise.all([
    User.countDocuments(base), User.countDocuments({ ...base, av: true, ...ok }), Announcement.countDocuments({ resolved: false }),
    ...DISTRICTS.map(d => User.countDocuments({ ...base, ...ok, district: d }))
  ]);
  const byDistrict = {}; DISTRICTS.forEach((d, i) => byDistrict[d] = per[i]);
  res.json({ donors, available, emergencies, byDistrict });
}));

/* ---------- donors ---------- */
async function findDonors(me, g, areaName, { district, av, verified, radius = 100, exclude = [], limit = 60 }) {
  const a = AREAS[areaName] || AREAS[me.area];
  const query = { _id: { $nin: [me._id, ...exclude] }, donor: true, blocked: { $ne: true }, "el.ok": { $ne: false }, g: { $in: C[g] } };
  if (district) query.district = district; if (av) query.av = true; if (verified) query.verified = true;
  return User.aggregate([{ $geoNear: { near: { type: "Point", coordinates: [a[1], a[0]] }, distanceField: "d", maxDistance: Math.min(+radius || 100, 200) * 1000, query, spherical: true } }, { $limit: 300 }]).then(rows => (av ? rows.filter(u => !waitDays(u)) : rows).slice(0, limit));
}
app.get("/api/donors", auth, profile, wrap(async (req, res) => {
  const q = req.query; if (!C[q.g]) return bad(res, "Choose a blood group");
  const out = await findDonors(req.user, q.g, q.area, { district: DISTRICTS.includes(q.district) ? q.district : "", av: q.av === "1", verified: q.verified === "1", radius: q.radius });
  // phone numbers are never returned here
  // availability = the donor's switch is on AND the donation interval (90 days men, 120 days women) is complete
  res.json(out.map(u => { const w = waitDays(u); return { id: u._id, name: u.name, g: u.g, area: u.area, district: u.district, age: ageOf(u.dob), km: u.d / 1000, av: u.av !== false && !w, wait: w, next: w ? nextOn(u) : null, verified: true }; }).sort((a, b) => (b.av - a.av) || a.km - b.km));
}));

/* ---------- requests ---------- */
async function createRequest(me, donor, g, area, batch, ex = {}) {
  if (!ex.auto && await Request.countDocuments({ from: me._id, createdAt: { $gte: new Date(Date.now() - 36e5) } }) >= 8) { const e = new Error("Limit reached: 8 requests per hour. Try again later."); e.status = 429; throw e; }
  const _id = new Types.ObjectId();
  const r = await Request.create({ _id, batch: batch || _id, from: me._id, to: donor._id, g, area, district: AREAS[area][2], ...ex });
  emit(donor._id, "request:new", { name: me.name, g, area });
  push([donor._id], { title: "Blood request for you", body: `${me.name} needs ${g} blood${ex.hospital ? " at " + ex.hospital : ""} near ${area}. Open LifeLink to reply.`, tag: "req" }).catch(() => {});
  return r;
}
app.post("/api/requests", auth, profile, wrap(async (req, res) => {
  const { to, g, area } = req.body; if (!C[g] || !AREAS[area] || !Types.ObjectId.isValid(to)) return bad(res, "Invalid request");
  const d = await User.findOne({ _id: to, blocked: { $ne: true } });
  if (!d || String(d._id) === String(req.user._id) || !d.donor || (d.el && d.el.ok === false) || !C[g].includes(d.g)) return bad(res, "This donor can't be requested", 404);
  if (d.av === false || waitDays(d)) return bad(res, "This donor is not available for donation yet.", 409);
  if (await Request.findOne({ from: req.user._id, to: d._id, g, status: "pending" })) return bad(res, "You already asked this donor", 409);
  await createRequest(req.user, d, g, area, null, extras(req.body)); res.json({ ok: true });
}));
app.get("/api/requests", auth, profile, wrap(async (req, res) => {
  const me = req.user._id;
  const inc = await Request.find({ to: me }).sort("-createdAt").limit(50).populate("from", "name phone blocked");
  const out = await Request.find({ from: me }).sort("-createdAt").limit(50).populate("to", "name phone");
  const latest = {}, got = {};
  out.forEach(r => { const k = String(r.batch); if (!latest[k] || r.createdAt > latest[k]) latest[k] = r.createdAt; if (r.status === "accepted") got[k] = 1; });
  res.json({
    incoming: inc.filter(r => r.from && !r.from.blocked).map(r => ({ id: r._id, fromName: r.from.name, g: r.g, area: r.area, district: r.district, hospital: r.hospital, units: r.units, urgency: r.urgency, status: r.status, ts: r.createdAt, respAt: r.respondedAt, phone: r.status === "accepted" ? r.from.phone : undefined })),
    outgoing: out.filter(r => r.to).map(r => ({ id: r._id, to: r.to._id, toName: r.to.name, g: r.g, area: r.area, hospital: r.hospital, units: r.units, urgency: r.urgency, status: r.status, ts: r.createdAt, respAt: r.respondedAt, phone: r.status === "accepted" ? r.to.phone : undefined, canNext: r.status === "declined" && +latest[String(r.batch)] === +r.createdAt && !got[String(r.batch)] }))
  });
}));
app.patch("/api/requests/:id", auth, profile, wrap(async (req, res) => {
  const st = req.body.status; if (!["accepted", "declined"].includes(st)) return bad(res, "Invalid status");
  const r = await Request.findOneAndUpdate({ _id: req.params.id, to: req.user._id, status: "pending" }, { status: st, respondedAt: new Date() }, { new: true });
  if (!r) return bad(res, "Request not found", 404);
  if (st === "accepted") { const fr = await User.findById(r.from).select("name"); logAct(req.user, "emergency", `Accepted a request from ${fr ? fr.name : "a member"}`); await req.user.save(); }
  emit(r.from, "request:update", { name: req.user.name, status: st });
  push([r.from], { title: st === "accepted" ? `${req.user.name} is available` : `${req.user.name} can't donate`, body: st === "accepted" ? "Open LifeLink to see the contact number." : "Open LifeLink and ask the next donor.", tag: "resp" }).catch(() => {});
  res.json({ ok: true });
}));
app.post("/api/requests/:id/next", auth, profile, wrap(async (req, res) => {
  const r = await Request.findOne({ _id: req.params.id, from: req.user._id, status: "declined" });
  if (!r) return bad(res, "Request not found", 404);
  const all = await Request.find({ batch: r.batch }).select("to status createdAt");
  if (all.some(x => x.status === "accepted" || x.createdAt > r.createdAt)) return bad(res, "Already handled", 409);
  const c = await findDonors(req.user, r.g, r.area, { av: true, exclude: all.map(x => x.to) , limit: 1 });
  if (!c.length) return bad(res, "No more available donors nearby. Send an emergency announcement.", 404);
  await createRequest(req.user, c[0], r.g, r.area, r.batch, { hospital: r.hospital, units: r.units, urgency: r.urgency }); res.json({ ok: true, name: c[0].name });
}));

/* ---------- auto-ask the next donor ---------- */
// a request with no reply after 10 minutes expires and the next nearest available donor is asked (max 5 automatic asks per request)
const AUTO_MS = 10 * 60e3, AUTO_MAX = 5;
async function autoAsk() {
  const due = await Request.find({ status: "pending", escalated: { $ne: true }, createdAt: { $lte: new Date(Date.now() - AUTO_MS) } }).limit(50);
  for (const r of due) {
    const claimed = await Request.findOneAndUpdate({ _id: r._id, status: "pending", escalated: { $ne: true } }, { escalated: true });
    if (!claimed) continue; // another server instance got it
    const all = await Request.find({ batch: r.batch }).select("to status createdAt");
    if (all.some(x => x.status === "accepted" || x.createdAt > r.createdAt)) { await Request.updateOne({ _id: r._id }, { status: "expired" }); continue; }
    const [me, old] = await Promise.all([User.findById(r.from), User.findById(r.to).select("name")]);
    if (!me || me.blocked || all.length > AUTO_MAX) continue;
    const c = await findDonors(me, r.g, r.area, { av: true, exclude: all.map(x => x.to), limit: 1 });
    if (!c.length) { push([me._id], { title: "No reply to your blood request", body: "No other available donors nearby. Post an emergency request.", tag: "resp" }).catch(() => {}); emit(me._id, "request:update", {}); continue; }
    await Request.updateOne({ _id: r._id }, { status: "expired" });
    await createRequest(me, c[0], r.g, r.area, r.batch, { hospital: r.hospital, units: r.units, urgency: r.urgency, auto: true });
    emit(me._id, "request:update", {});
    push([me._id], { title: `${old ? old.name : "A donor"} did not reply`, body: `We asked ${c[0].name} instead.`, tag: "resp" }).catch(() => {});
  }
}

/* ---------- announcements ---------- */
app.get("/api/announcements", auth, profile, wrap(async (req, res) => {
  const me = req.user, list = await Announcement.find().sort("-createdAt").limit(50).populate("from", "name phone blocked verified").populate("responders.user", "name g area phone");
  res.json(list.filter(a => a.from && !a.from.blocked).map(a => {
    const mine = String(a.from._id) === String(me._id), helped = a.responders.some(x => x.user && String(x.user._id) === String(me._id));
    return { id: a._id, authorId: a.from._id, fromName: a.from.name, g: a.g, area: a.area, district: a.district, hospital: a.hospital, units: a.units, urgency: a.urgency, note: a.note, resolved: a.resolved, ts: a.createdAt, mine, helped,
      canHelp: !mine && !a.resolved && eligible(me) && C[a.g].includes(me.g),
      contact: helped ? a.from.phone : undefined, // author's phone only after you offered to help
      responders: mine ? a.responders.filter(x => x.user).map(x => ({ name: x.user.name, g: x.user.g, area: x.user.area, phone: x.user.phone })) : undefined };
  }));
}));
app.post("/api/announcements", auth, profile, wrap(async (req, res) => {
  const { g, area } = req.body; if (!C[g] || !AREAS[area]) return bad(res, "Invalid announcement");
  if (await Announcement.findOne({ from: req.user._id, createdAt: { $gte: new Date(Date.now() - 10 * 60e3) } })) return bad(res, "Limit: one announcement every 10 minutes", 429);
  await Announcement.create({ from: req.user._id, g, area, district: AREAS[area][2], ...extras(req.body), note: String(req.body.note || "").trim().slice(0, 300) });
  io.emit("announcement:new");
  const note = String(req.body.note || "").trim().slice(0, 80);
  later(findDonors(req.user, g, area, { av: true, radius: 50, limit: 200 }).then(ds => push(ds.map(d => d._id), { title: `Emergency: ${g} blood needed`, body: `${req.body.hospital ? String(req.body.hospital).trim().slice(0, 60) + ", " : ""}${area}, ${AREAS[area][2]}${note ? ". " + note : ""}`, tag: "ann" })));
  res.json({ ok: true });
}));
app.post("/api/announcements/:id/help", auth, profile, wrap(async (req, res) => {
  const me = req.user, a = await Announcement.findById(req.params.id);
  if (!a || a.resolved || String(a.from) === String(me._id) || !eligible(me) || !C[a.g].includes(me.g)) return bad(res, "You can't respond to this", 403);
  await Announcement.updateOne({ _id: a._id, "responders.user": { $ne: me._id } }, { $push: { responders: { user: me._id } } });
  logAct(me, "emergency", `Responded to an emergency in ${a.area}`); await me.save();
  emit(a.from, "announcement:update"); res.json({ ok: true });
}));
app.patch("/api/announcements/:id/resolve", auth, wrap(async (req, res) => {
  const r = await Announcement.updateOne({ _id: req.params.id, from: req.user._id }, { resolved: true });
  if (!r.matchedCount) return bad(res, "Not found", 404); io.emit("announcement:update"); res.json({ ok: true });
}));
app.delete("/api/announcements/:id", auth, wrap(async (req, res) => {
  const f = req.user.role === "admin" ? { _id: req.params.id } : { _id: req.params.id, from: req.user._id };
  await Announcement.deleteOne(f); io.emit("announcement:update"); res.json({ ok: true });
}));

/* ---------- reports ---------- */
/* ---------- news: real articles only (see news.js), refreshed automatically and on demand ---------- */
const news = require("./news");
const NewsStore = mongoose.model("NewsStore", new Schema({ _id: String, at: Number, articles: [Schema.Types.Mixed], ok: Number, failed: Number }, { minimize: false }));
const NEWS_EVERY = Math.max(1, +process.env.NEWS_REFRESH_HOURS || 6) * 3600e3;
let newsCache = { at: 0, articles: [], ok: 0, failed: 0 }, newsRun = null, newsFail = false, newsLast = 0;
async function refreshNews() {
  if (newsRun) return newsRun;
  newsRun = (async () => {
    try {
      const r = await news.collect({ prev: newsCache.articles, gnewsKey: process.env.GNEWS_API_KEY, extraFeeds: String(process.env.NEWS_FEEDS || "").split(",").map(x => x.trim()).filter(Boolean), market: process.env.NEWS_MARKET || "en-IN", maxAgeDays: +process.env.NEWS_MAX_AGE_DAYS || 90 });
      newsLast = Date.now();
      if (r.ok && r.articles.length) { newsFail = false; newsCache = { at: Date.now(), articles: r.articles, ok: r.ok, failed: r.failed }; await NewsStore.replaceOne({ _id: "main" }, { _id: "main", ...newsCache }, { upsert: true }).catch(() => {}); }
      else { newsFail = true; console.error("news refresh failed:", r.errors.join(" | ")); }
    } catch (e) { newsFail = true; newsLast = Date.now(); console.error("news refresh error:", e.message); }
    finally { newsRun = null; }
  })();
  return newsRun;
}
const newsOut = (extra = {}) => ({ articles: newsCache.articles, updatedAt: newsCache.at || null, stale: newsFail && !!newsCache.articles.length, error: !newsCache.articles.length, sources: { ok: newsCache.ok, failed: newsCache.failed }, ...extra });
app.get("/api/news", auth, wrap(async (req, res) => {
  const old = Date.now() - newsCache.at > NEWS_EVERY;
  if (!newsCache.articles.length) { const p = refreshNews(); later(p); await Promise.race([p, new Promise(r => setTimeout(r, 15000))]); }
  else if (old && Date.now() - newsLast > 5 * 60e3) later(refreshNews());
  res.json(newsOut({ refreshing: !!newsRun }));
}));
app.post("/api/news/refresh", auth, wrap(async (req, res) => {
  if (Date.now() - newsLast < 2 * 60e3 && newsCache.articles.length) return res.json(newsOut({ cooldown: true, added: 0 }));
  const before = new Set(newsCache.articles.map(a => a.id));
  { const p = refreshNews(); later(p); await Promise.race([p, new Promise(r => setTimeout(r, 40000))]); }
  res.json(newsOut({ added: newsCache.articles.filter(a => !before.has(a.id)).length }));
}));

app.post("/api/reports", auth, profile, wrap(async (req, res) => {
  const { kind, targetId, ref, reason } = req.body;
  if (!Types.ObjectId.isValid(targetId) || !["donor", "announcement"].includes(kind)) return bad(res, "Invalid report");
  if (await Report.countDocuments({ by: req.user._id, createdAt: { $gte: new Date(Date.now() - DAY) } }) >= 5) return bad(res, "Report limit reached for today", 429);
  await Report.create({ by: req.user._id, target: targetId, kind, ref: String(ref || "").slice(0, 40), reason: String(reason || "Other").slice(0, 60) });
  io.emit("admin:update"); res.json({ ok: true });
}));

/* ---------- admin ---------- */
app.get("/api/admin/summary", auth, adminOnly, wrap(async (req, res) => {
  const users = await User.find({ name: { $exists: true } }).sort("-createdAt").limit(500);
  const reports = await Report.find().sort("-createdAt").limit(100).populate("by target", "name");
  const byDistrict = {}; DISTRICTS.forEach(d => byDistrict[d] = users.filter(u => u.district === d).length);
  const MONTHS = [], now = new Date(), fmtKey = d => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).format(d);
  for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 15); MONTHS.push({ key: fmtKey(d), label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric" }) }); }
  const since = new Date(now.getFullYear(), now.getMonth() - 6, 1);
  const bucket = async (Model, match = {}) => { const o = {}; (await Model.aggregate([{ $match: { createdAt: { $gte: since }, ...match } }, { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "Asia/Kolkata" } }, n: { $sum: 1 } } }])).forEach(x => o[x._id] = x.n); return o; };
  const [bm, br, ba, be, bn, bv, log] = await Promise.all([bucket(User, { name: { $exists: true } }), bucket(Request), bucket(Request, { status: "accepted" }), bucket(Announcement), bucket(Announcement, { "responders.0": { $exists: true } }), bucket(AdminLog, { action: "verified" }), AdminLog.find().sort("-createdAt").limit(60)]);
  const monthly = MONTHS.reverse().map(m => ({ label: m.label, members: bm[m.key] || 0, requests: br[m.key] || 0, accepted: ba[m.key] || 0, emergencies: be[m.key] || 0, answered: bn[m.key] || 0, verified: bv[m.key] || 0 }));
  res.json({
    monthly, log: log.map(l => ({ id: l._id, admin: l.adminName, action: l.action, targetName: l.targetName, detail: l.detail, ts: l.createdAt })),
    stats: { members: users.length, donors: users.filter(u => u.donor).length, available: users.filter(u => eligible(u) && u.av).length, verified: users.length, blocked: users.filter(u => u.blocked).length, reports: reports.length, byDistrict },
    users: users.map(u => ({ id: u._id, name: u.name, g: u.g, area: u.area, district: u.district, phone: u.phone, donor: u.donor, verified: true, gn: u.gn, blocked: u.blocked, role: u.role, email: u.email, last: u.last, donations: u.donations, ts: u.createdAt })),
    reports: reports.map(r => ({ id: r._id, target: r.target && r.target._id, targetName: r.target ? r.target.name : "Deleted user", byName: r.by ? r.by.name : "Unknown", kind: r.kind, reason: r.reason, ts: r.createdAt }))
  });
}));
app.patch("/api/admin/users/:id", auth, adminOnly, wrap(async (req, res) => {
  const set = {}; ["blocked"].forEach(k => { if (typeof req.body[k] === "boolean") set[k] = req.body[k]; });
  const upd = { $set: set };
  if (req.body.last !== undefined) {   // admins can correct a verified whole-blood donation date; availability is recalculated
    const l = req.body.last ? new Date(req.body.last) : null;
    if (l && (isNaN(l) || l > new Date())) return bad(res, "Enter a valid past date (YYYY-MM-DD)");
    set.last = l; if (l) upd.$push = { hist: { $each: [l], $position: 0, $slice: 30 } };
  }
  const old = await User.findOneAndUpdate({ _id: req.params.id, role: { $ne: "admin" } }, upd, { new: false });
  if (!old) return bad(res, "User not found", 404);
  if ("last" in set) { logAdmin(req.user, "donation", old, set.last ? "last donation " + fmtD(set.last) : "last donation cleared"); emit(old._id, "request:update", {}); }
  io.emit("donors:update"); io.emit("announcement:update"); res.json({ ok: true });
  if ("blocked" in set && set.blocked !== !!old.blocked) logAdmin(req.user, set.blocked ? "blocked" : "unblocked", old);
}));
app.delete("/api/admin/users/:id", auth, adminOnly, wrap(async (req, res) => {
  const u = await User.findOneAndDelete({ _id: req.params.id, role: { $ne: "admin" } }); if (u) logAdmin(req.user, "removed", u);
  io.emit("donors:update"); res.json({ ok: true });
}));
app.delete("/api/admin/reports/:id", auth, adminOnly, wrap(async (req, res) => {
  const r = await Report.findByIdAndDelete(req.params.id).populate("target", "name"); if (r) logAdmin(req.user, "dismissed", r.target || { name: "a deleted member" });
  res.json({ ok: true });
}));

/* ---------- realtime ---------- */
io.use(async (socket, next) => {
  try {
    const id = jwt.verify(cookie.parse(socket.handshake.headers.cookie || "").tok || "", JWT_SECRET).id;
    const u = await User.findById(id).select("blocked role"); if (!u || u.blocked) return next(new Error("unauthorized"));
    socket.join("u:" + id); if (u.role === "admin") socket.join("admins"); next();
  } catch { next(new Error("unauthorized")); }
});

app.use((err, req, res, next) => { if (err.status !== 429 && err.status !== 400) console.error(err); res.status(err.status || 500).json({ error: err.status ? err.message : "Something went wrong" }); });
let dbP = null;
function dbReady() {
  return dbP || (dbP = (async () => {
    await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 10000, maxPoolSize: 5 });
    await User.init();
    const n = await NewsStore.findById("main").lean().catch(() => null);
    if (n) newsCache = { at: n.at, articles: n.articles || [], ok: n.ok || 0, failed: n.failed || 0 };
  })().catch(e => { dbP = null; throw e; }));
}
if (ON_VERCEL) module.exports = app;
else dbReady().then(() => {
  if (Date.now() - newsCache.at > NEWS_EVERY) refreshNews();
  setInterval(() => refreshNews(), NEWS_EVERY);
  setInterval(() => autoAsk().catch(e => console.error("autoAsk", e.message)), 60e3);
  server.listen(PORT, () => console.log("LifeLink running on http://localhost:" + PORT));
}).catch(e => { console.error("MongoDB connection failed:", e.message); process.exit(1); });
