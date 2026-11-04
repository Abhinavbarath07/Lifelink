"use strict";
/* LifeLink news collector.
   Pulls real articles from official RSS feeds and news search feeds, keeps only blood-donation related items
   with a valid link and publication date, removes duplicates and sorts them (official sources get a small boost).
   Nothing is generated or invented: if every source fails, the caller keeps the previous articles. */

const crypto = require("crypto");

const OFFICIAL_HOSTS = ["who.int", "redcross.org", "redcrossblood.org", "indianredcross.org", "ifrc.org", "icrc.org", "nhsbt.nhs.uk", "nhs.uk", "pib.gov.in", "mohfw.gov.in", "nbtc.naco.gov.in", "naco.gov.in", "nhm.gov.in", "icmr.gov.in", "cdc.gov", "nih.gov", "lifeblood.com.au", "blood.ca", "paho.org", "searo.who.int"];
const isOfficialHost = h => { h = String(h || "").toLowerCase().replace(/^www\./, ""); return /\.gov(\.[a-z]{2})?$/.test(h) || h.endsWith(".gov.in") || OFFICIAL_HOSTS.some(o => h === o || h.endsWith("." + o)); };
const hostOf = u => { try { return new URL(u).hostname.toLowerCase(); } catch (e) { return ""; } };

/* official feeds that are read directly (more can be added with NEWS_FEEDS=url1,url2) */
const DIRECT_FEEDS = [
  { name: "World Health Organization", url: "https://www.who.int/rss-feeds/news-english.xml", official: true }
];

/* topics searched on the news search feeds; site: queries target official publishers */
const QUERIES = [
  "blood donation", "blood donor", "blood donation camp", "blood donation drive",
  "blood shortage OR \"blood appeal\" OR \"urgent need for blood\"",
  "World Blood Donor Day", "blood bank technology OR transfusion research OR \"blood donation research\"",
  "blood donation India", "blood donation government scheme OR e-RaktKosh OR NBTC",
  "\"saved by blood donation\" OR \"blood donor story\" OR \"life saved\" blood donor",
  "site:who.int blood donation", "site:redcross.org blood donation", "site:indianredcross.org blood",
  "site:nhsbt.nhs.uk blood donation", "site:pib.gov.in blood donation", "site:mohfw.gov.in blood"
];

/* ---------- text helpers ---------- */
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "\u2019", lsquo: "\u2018", ldquo: "\u201c", rdquo: "\u201d", ndash: "\u2013", mdash: "\u2014", hellip: "\u2026" };
const decode = t => String(t || "").replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d)).replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] !== undefined ? ENT[n.toLowerCase()] : m);
const clean = t => decode(String(t || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const raw = (x, t) => { const m = x.match(new RegExp("<" + t + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + t + ">", "i")); return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1") : ""; };
const attr = (x, tagName, a) => { const m = x.match(new RegExp("<" + tagName + "\\s[^>]*?\\b" + a + "\\s*=\\s*[\"']([^\"']+)[\"']", "i")); return m ? decode(m[1]) : ""; };
const words = t => String(t || "").toLowerCase().replace(/[^a-z0-9\u0900-\u0dff ]+/g, " ").split(/\s+/).filter(w => w.length > 3);
const cut = (t, n) => { t = String(t || ""); if (t.length <= n) return t; const s = t.slice(0, n); return s.slice(0, Math.max(s.lastIndexOf(" "), n - 30)).replace(/[ ,;:\-]+$/, "") + "\u2026"; };

/* ---------- RSS / Atom parsing ---------- */
function parseRss(xml, hint = {}) {
  const blocks = String(xml || "").match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.map(b => {
    let link = clean(raw(b, "link")) || attr(b, "link", "href") || clean(raw(b, "guid"));
    const bing = link.match(/[?&]url=([^&]+)/); if (/bing\.com\/news\/apiclick/i.test(link) && bing) { try { link = decodeURIComponent(bing[1]); } catch (e) {} }
    const descHtml = raw(b, "description") || raw(b, "summary") || raw(b, "content:encoded") || raw(b, "content");
    let image = attr(b, "News:Image", "src") || clean(raw(b, "News:Image")) || attr(b, "media:thumbnail", "url") || attr(b, "media:content", "url") || (/image/i.test(attr(b, "enclosure", "type")) ? attr(b, "enclosure", "url") : "");
    if (!image) { const im = decode(descHtml).match(/<img[^>]+src=["']([^"']+)["']/i) || descHtml.match(/<img[^>]+src=["']([^"']+)["']/i); if (im) image = decode(im[1]); }
    return {
      title: clean(raw(b, "title")), url: link,
      date: clean(raw(b, "pubDate")) || clean(raw(b, "dc:date")) || clean(raw(b, "published")) || clean(raw(b, "updated")),
      summary: clean(descHtml), image,
      source: clean(raw(b, "News:Source")) || clean(raw(b, "source")) || hint.source || "",
      official: !!hint.official
    };
  });
}

/* ---------- relevance, country, categories ---------- */
const POS = /\bblood\s+(donat\w*|donor\w*|bank\w*|drive\w*|camp\w*|bag\w*|supply|supplies|stock\w*|shortage\w*|collection|appeal|transfusion\w*|unit\w*|centre|center)|\b(donat\w*|giv\w*)\s+(of\s+)?blood\b|\bblood\b[^.]{0,60}\bdonor|\b(plasma|platelet)s?\s+donat|\btransfusion|\bthalass[a]?emi|\bsickle[- ]cell|\bh[a]?emophilia|\be-?raktkosh|\bNBTC\b|national blood transfusion|blood donor day|\bblood donors?\b|\bdonate blood|\bdonated blood/i;
const NEG = /blood pressure|blood sugar|blood glucose|blood cancer|blood test|bloodshed|blood clot|bloody|blood feud|blood moon|blood money|blood vessel/i;
const STRONG = /donat|donor|transfusion|blood bank|blood drive|blood camp|thalass|sickle/i;
function relevant(a) { const t = a.title + " " + (a.summary || ""); return POS.test(t) && !(NEG.test(t) && !STRONG.test(t)); }

const COUNTRIES = [
  ["India", /\bIndia\b|\bIndian\b|Chennai|Mumbai|Delhi|Kolkata|Bengaluru|Bangalore|Hyderabad|Kerala|Tamil Nadu|Karnataka|Maharashtra|Gujarat|Uttar Pradesh|Rajasthan|Odisha|Bihar|Assam|Telangana|Andhra|Pune\b|Lucknow|Jaipur|Kanchipuram|Chengalpattu|Thiruvallur|Coimbatore|Madurai|Chandigarh|Bhopal|Patna|Nagpur|Indian Red Cross|NBTC|e-?RaktKosh|\bPIB\b|Ministry of Health and Family Welfare|\bMoHFW\b/],
  ["United Kingdom", /\bUK\b|Britain|British|England|Scotland|Wales\b|\bNHS\b|London|Northern Ireland/],
  ["United States", /\bU\.?S\.?A?\b|America|American Red Cross|California|Texas|New York|Florida|Ohio|Michigan|Washington|Illinois|Pennsylvania/],
  ["Australia", /Australia|Lifeblood|Sydney|Melbourne|Queensland|Victoria\b/], ["Canada", /Canad(a|ian)/], ["Ireland", /Ireland|Irish/],
  ["New Zealand", /New Zealand/], ["Pakistan", /Pakistan|Karachi|Lahore|Islamabad/], ["Bangladesh", /Bangladesh|Dhaka/], ["Nepal", /Nepal|Kathmandu/],
  ["Sri Lanka", /Sri Lanka|Colombo/], ["China", /China|Chinese|Beijing|Shanghai/], ["Japan", /Japan|Tokyo/], ["Nigeria", /Nigeria|Lagos|Abuja/],
  ["Kenya", /Kenya|Nairobi/], ["South Africa", /South Africa|Johannesburg|Cape Town/], ["Ghana", /Ghana|Accra/], ["Uganda", /Uganda|Kampala/],
  ["UAE", /\bUAE\b|Dubai|Abu Dhabi|Emirates/], ["Saudi Arabia", /Saudi/], ["Malaysia", /Malaysia/], ["Singapore", /Singapore/], ["Philippines", /Philippines|Manila/],
  ["Indonesia", /Indonesia/], ["Zimbabwe", /Zimbabwe/], ["Egypt", /Egypt|Cairo/], ["Brazil", /Brazil/], ["Germany", /Germany|German\b/], ["France", /France|French\b/]
];
const TLD = { in: "India", uk: "United Kingdom", au: "Australia", ca: "Canada", nz: "New Zealand", pk: "Pakistan", bd: "Bangladesh", lk: "Sri Lanka", ng: "Nigeria", ke: "Kenya", za: "South Africa", ie: "Ireland", my: "Malaysia", sg: "Singapore", ph: "Philippines" };
function detectCountry(a) {
  const t = a.title + " " + (a.summary || "") + " " + (a.source || "");
  for (const [c, re] of COUNTRIES) if (re.test(t)) return c;
  const h = hostOf(a.url), tld = h.split(".").pop(), second = h.split(".").slice(-2)[0];
  if (/\.gov\.in$|\.nic\.in$/.test(h)) return "India";
  if (TLD[tld] && !/^(com|co|org|net)$/.test(second || "")) return TLD[tld];
  if (TLD[tld] && h.split(".").length >= 3) return TLD[tld];
  return "";
}
const CAT = {
  donors: /\b(hero|heroes|milestone|honou?r\w*|award\w*|centurion|felicitat\w*|record|saved\b[^.]{0,30}lives|lifesaver|salute\w*|recogni[sz]\w*|\d+(st|nd|rd|th)\b[^.]{0,15}\b(time|donation)|gives blood|donates blood|donor stor\w*|life-?saving|thank\w*)\b/i,
  camps: /\bcamps?\b|\bdrives?\b|mega\b|blood donation (event|programme|program|session)|organi[sz]ed|donation centre|donation center|mobile unit|bloodmobile/i,
  research: /research|study|studies|technology|technique|innovat\w*|\bAI\b|artificial|lab-grown|trial|scientist\w*|develop\w*|blood bank\w*|transfusion|storage|app\b|platform|digital|e-?raktkosh|breakthrough|universal blood|discover\w*/i,
  awareness: /awareness|campaign|world blood donor day|voluntary blood donation day|\bday\b|\bweek\b|\bmonth\b|rally|theme|slogan|pledge|appeal|shortage|urgent|emergency|webinar|seminar|summit|conference|celebrat\w*/i
};
function categorize(a) {
  const t = a.title + " " + (a.summary || ""), c = ["latest"];
  if (a.country === "India") c.push("india"); else c.push("world");
  for (const k of Object.keys(CAT)) if (CAT[k].test(t)) c.push(k);
  return c;
}
const URGENT = /shortage|urgent|critical|emergency|appeal|running low|low stock|desperate/i;

/* ---------- dedupe ---------- */
const canon = u => { try { const x = new URL(u); x.hash = ""; for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ocid|cmp|ref)/i.test(k)) x.searchParams.delete(k); return (x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/$/, "") + x.search).toLowerCase(); } catch (e) { return u; } };
const redirector = u => /(^|\.)(news\.google\.com|bing\.com)$/.test(hostOf(u));
const jac = (a, b) => { if (!a.size || !b.size) return 0; let i = 0; for (const w of a) if (b.has(w)) i++; return i / (a.size + b.size - i); };
const better = (a, b) => ((b.official ? 4 : 0) + (b.image ? 2 : 0) + (b.summary ? 1 : 0) + (redirector(b.url) ? 0 : 2) + (new Date(b.date) > new Date(a.date) ? 0 : 0)) > ((a.official ? 4 : 0) + (a.image ? 2 : 0) + (a.summary ? 1 : 0) + (redirector(a.url) ? 0 : 2));
function dedupe(list) {
  const out = [], urls = new Map();
  for (const a of list) {
    const k = canon(a.url), ws = new Set(words(a.title));
    let hit = urls.get(k); if (hit === undefined) hit = out.findIndex(o => o._w.size >= 3 && jac(o._w, ws) >= 0.7);
    if (hit === undefined || hit < 0) { const o = { ...a, _w: ws }; out.push(o); urls.set(k, out.length - 1); continue; }
    const o = out[hit], keep = better(o, a) ? a : o, other = keep === a ? o : a;
    out[hit] = { ...keep, image: keep.image || other.image, summary: keep.summary || other.summary, official: keep.official || other.official, source: keep.source || other.source, _w: ws.size > o._w.size ? ws : o._w };
    urls.set(k, hit);
  }
  return out.map(({ _w, ...a }) => a);
}

/* ---------- network ---------- */
const UA = "Mozilla/5.0 (compatible; LifeLinkNews/1.0; +blood donation news reader)";
async function getText(url, ms = 9000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml, text/html;q=0.8, */*;q=0.5" } });
  if (!r.ok) throw new Error(hostOf(url) + " " + r.status); return r.text();
}
const publicUrl = u => { try { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) return false; const h = x.hostname; return !(h === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":") || /\.(local|internal|lan)$/.test(h) || !h.includes(".")); } catch (e) { return false; } };
async function ogImage(url) {
  let u = url;
  for (let i = 0; i < 3; i++) {
    if (!publicUrl(u) || redirector(u)) return "";
    const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(4500), headers: { "User-Agent": UA, Accept: "text/html" } });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { u = new URL(r.headers.get("location"), u).href; continue; }
    if (!r.ok || !/html/i.test(r.headers.get("content-type") || "")) return "";
    const reader = r.body.getReader(); let html = "", n = 0; const dec = new TextDecoder();
    while (n < 160000) { const { value, done } = await reader.read(); if (done) break; n += value.length; html += dec.decode(value, { stream: true }); if (/<\/head>/i.test(html)) break; }
    try { reader.cancel(); } catch (e) {}
    const m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i);
    if (!m) return ""; try { const img = new URL(decode(m[1]), u).href; return /^https:\/\//.test(img) ? img : ""; } catch (e) { return ""; }
  }
  return "";
}
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k).catch(e => ({ __err: e })); } })); return out; }

/* ---------- collect ---------- */
async function collect(o = {}) {
  const maxAge = (o.maxAgeDays || 90) * 864e5, now = Date.now(), prev = o.prev || [];
  const jobs = [];
  for (const f of DIRECT_FEEDS.concat((o.extraFeeds || []).map(u => ({ name: "", url: u, official: isOfficialHost(hostOf(u)) })))) jobs.push({ url: f.url, hint: { source: f.name, official: f.official } });
  const mk = o.market || "en-IN", gl = (mk.split("-")[1] || "IN").toUpperCase(), hl = mk;
  for (const q of QUERIES) {
    jobs.push({ url: `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&setmkt=${mk}`, hint: {} });
    jobs.push({ url: `https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:60d")}&hl=${hl}&gl=${gl}&ceid=${gl}:${hl.split("-")[0]}`, hint: {}, google: true });
  }
  let items = [], ok = 0, failed = 0; const errors = [];
  const res = await pool(jobs, 6, async j => parseRss(await getText(j.url), j.hint).map(a => ({ ...a, google: !!j.google })));
  res.forEach((r, i) => { if (Array.isArray(r)) { ok++; items.push(...r); } else { failed++; errors.push(String(r.__err && r.__err.message || r.__err)); } });
  if (o.gnewsKey) {
    for (const q of ["blood donation", "blood donor", "blood donation India"]) {
      try { const j = JSON.parse(await getText(`https://gnews.io/api/v4/search?q=${encodeURIComponent(q)}&lang=en&max=10&sortby=publishedAt&apikey=${o.gnewsKey}`)); ok++; items.push(...(j.articles || []).map(a => ({ title: a.title, url: a.url, image: a.image, source: a.source && a.source.name, date: a.publishedAt, summary: a.description, official: false }))); } catch (e) { failed++; errors.push("gnews"); }
    }
  }
  const articles = build(items.concat(prev.map(p => ({ ...p, prev: true }))), now, maxAge);
  /* thumbnails: reuse what we already have, then read og:image for the newest articles that still have none */
  const known = new Map(prev.map(p => [canon(p.url), p.image]));
  for (const a of articles) if (!a.image && known.get(canon(a.url))) a.image = known.get(canon(a.url));
  const need = articles.filter(a => !a.image && !redirector(a.url)).slice(0, o.imageLimit === undefined ? 30 : o.imageLimit);
  const imgs = await pool(need, 5, a => ogImage(a.url)); need.forEach((a, i) => { if (typeof imgs[i] === "string" && imgs[i]) a.image = imgs[i]; });
  return { articles, ok, failed, errors: errors.slice(0, 5) };
}
/* validate, filter, dedupe, rank. Pure function so it can be tested with sample feed text. */
function build(items, now = Date.now(), maxAge = 90 * 864e5) {
  const good = [];
  for (let a of items) {
    const t = Date.parse(a.date); if (!a.title || !publicUrl(a.url) || isNaN(t) || t > now + 36e5 * 36 || now - t > maxAge) continue;
    let title = String(a.title).trim(), source = String(a.source || "").trim();
    const m = title.match(/^(.*\S)\s+[-\u2013\u2014|]\s+([^-\u2013\u2014|]{2,45})$/);
    if (m && (!source || m[2].trim().toLowerCase() === source.toLowerCase() || a.google)) { title = m[1]; source = source || m[2].trim(); }
    let summary = String(a.summary || "").trim(); const tw = new Set(words(title));
    if (!summary || jac(new Set(words(summary)), tw) > 0.6 || summary.toLowerCase().startsWith(title.toLowerCase().slice(0, 40))) summary = "";
    const h = hostOf(a.url); if (!source && !redirector(a.url)) source = h.replace(/^www\./, "");
    const x = { title: cut(title, 180), url: a.url, image: /^https:\/\//i.test(a.image || "") ? a.image : "", source: cut(source, 60), date: new Date(t).toISOString(), summary: cut(summary, 260), official: !!a.official || isOfficialHost(h) };
    if (!relevant(x)) continue; good.push(x);
  }
  good.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return dedupe(good).map(a => { const c = { ...a, country: detectCountry(a) }; return { id: crypto.createHash("sha1").update(canon(a.url)).digest("hex").slice(0, 12), ...c, urgent: URGENT.test(a.title), cats: categorize(c) }; })
    .sort((a, b) => (Date.parse(b.date) + (b.official ? 2 * 864e5 : 0)) - (Date.parse(a.date) + (a.official ? 2 * 864e5 : 0))).slice(0, 80);
}

module.exports = { collect, build, parseRss, relevant, detectCountry, categorize, dedupe, isOfficialHost, QUERIES, DIRECT_FEEDS };
