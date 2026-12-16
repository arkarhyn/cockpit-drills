// Offline copy of the site, so it opens with no connection (on a plane, say).
// Network first: online you always get the latest deploy; offline, the last copy saved.
// Only this site's own files are cached. History lives in localStorage, never here.
const CACHE = "cockpit-drills-offline-v1";
const FONT_HOSTS = [];
const EXTRA = ["manifest.webmanifest", "icons/icon.svg"];
const WAIT_MS = 4000;  // slow network: after this, answer from the copy if there is one
const SCOPE = self.registration.scope;

// Saves the page and every file it loads (read from index.html), plus EXTRA.
async function saveCopy() {
  const c = await caches.open(CACHE);
  const res = await fetch(SCOPE, { cache: "reload" });
  if (!res.ok) throw new Error("index " + res.status);
  const html = await res.clone().text();
  await c.put(SCOPE, res);
  const urls = new Set(EXTRA.map(u => new URL(u, SCOPE).href));
  for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const u = new URL(m[1].replace(/&amp;/g, "&"), SCOPE);
    if (u.origin === location.origin || (FONT_HOSTS.includes(u.hostname) && u.pathname !== "/")) urls.add(u.href);  // skip bare preconnect hosts
  }
  urls.delete(SCOPE);
  let n = 1;
  await Promise.all([...urls].map(async u => {
    const own = new URL(u).origin === location.origin;
    const r = await fetch(u, { cache: "reload", mode: own ? "same-origin" : "cors" }).catch(e => { if (own) throw e; });
    if (!r) return;  // a web font that would not load: the page falls back to system fonts
    if (!r.ok) { if (own) throw new Error(u + " " + r.status); return; }
    const css = u.startsWith("https://fonts.googleapis.com/") ? await r.clone().text() : "";
    await c.put(u, r);
    n++;
    if (css) n += await saveFontFiles(c, css);
  }));
  // Drop older versions of this site's files (file.js?v=old) that the page no longer loads.
  for (const k of await c.keys()) if (k.url.startsWith(SCOPE) && /[?&]v=/.test(k.url) && !urls.has(k.url)) await c.delete(k);
  return n;
}
// The Google Fonts stylesheet names the font files; save those too.
async function saveFontFiles(c, css) {
  const files = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map(m => m[1]);
  await Promise.all(files.map(async u => { if (await c.match(u)) return; const r = await fetch(u, { mode: "cors" }); if (r.ok) await c.put(u, r); }));
  return files.length;
}

self.addEventListener("install", e => { e.waitUntil(saveCopy().catch(() => {})); self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("cockpit-drills-offline-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// The page sends "save" (when opened with ?offline): refresh the copy now and report back.
self.addEventListener("message", e => {
  if (e.data !== "save" || !e.ports[0]) return;
  e.waitUntil(saveCopy().then(n => e.ports[0].postMessage({ ok: true, n }), err => e.ports[0].postMessage({ ok: false, err: String(err.message || err) })));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const u = new URL(req.url);
  if (FONT_HOSTS.includes(u.hostname)) { e.respondWith(fromCopyFirst(req)); return; }
  if (u.origin !== location.origin) return;
  e.respondWith(fromNetworkFirst(req));
});
async function fromCopyFirst(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) c.put(req, r.clone());
  return r;
}
async function fromNetworkFirst(req) {
  const c = await caches.open(CACHE);
  const copy = () => c.match(req).then(h => h || (req.mode === "navigate" ? c.match(SCOPE) : undefined));
  const net = fetch(req).then(r => { if (r.ok && r.type === "basic") c.put(req, r.clone()); return r; });
  const slow = new Promise(res => setTimeout(res, WAIT_MS, "slow"));
  try {
    const first = await Promise.race([net, slow]);
    if (first !== "slow") return first;
    const h = await copy();
    return h || await net;
  } catch (err) {
    const h = await copy();
    if (h) return h;
    throw err;
  }
}
