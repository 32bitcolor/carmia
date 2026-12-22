// Server recapture: open a captured screen's address in Carmia's server browser with an app connection's saved
// session, and capture it the way Carmia Capture does in Chrome (the extension's own serializer and page patches,
// built into capture-page.js and capture-patches.js by `node apps/capture-extension/build.mjs --server`).
//
//   POST /recapture { url, allowedHosts, session, viewport: { width, height }, scroll: { x, y } }
//     → { signedIn: true, url, title, viewport, html, scroll, files: [{ url, mime, data (base64) }], missing, session }
//     → { signedIn: false, url }  when the app shows a sign-in page instead (the session expired)
//
// The studio stores the files, swaps their addresses for cf-asset:<sha256> and puts the screen in recapture review.
// The live view (live.mjs) captures the page on show with the same serialize().
//
// Safety: the page stays on the connection's sites (other top-level navigations are refused), every request goes
// through the guard proxy (public addresses only), downloads are refused, nothing is clicked.
import { readFileSync } from "node:fs";
import { guardedContextOptions } from "./guard-proxy.mjs";
import { appHosts, hostMatches, isPublic, settle, signInState } from "./capture.mjs";
import { keepHosts } from "./live.mjs";

const ALLOW_PRIVATE = process.env.CAPTURE_ALLOW_PRIVATE === "1";
const MAX_FILE = 20 * 1024 * 1024;
const MAX_TOTAL = 150 * 1024 * 1024;
const here = new URL(".", import.meta.url).pathname;
let scripts;
function bundles() {
  if (scripts) return scripts;
  try {
    scripts = { page: readFileSync(`${here}capture-page.js`, "utf8"), patches: readFileSync(`${here}capture-patches.js`, "utf8") };
  } catch {
    throw Object.assign(new Error("Server recapture isn't built on this server (capture-page.js is missing). Run node apps/capture-extension/build.mjs --server."), { status: 503 });
  }
  return scripts;
}

const sizeOf = (v) => ({ width: Math.min(3840, Math.max(320, Math.round(v?.width ?? 1280))), height: Math.min(2400, Math.max(320, Math.round(v?.height ?? 800))) });
const KEEP = new Set(["image", "font", "stylesheet", "media"]);

function dataUrlFile(u) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(u);
  if (!m) return null;
  const buf = m[2] ? Buffer.from(m[3], "base64") : Buffer.from(decodeURIComponent(m[3]), "utf8");
  return { mime: m[1] || "application/octet-stream", buf };
}

/** Wait for the page to stop changing: no DOM changes for a moment (at most a few seconds), fonts loaded. */
export async function quiet(page, ms = 700, max = 8000) {
  await page
    .evaluate(
      ([ms, max]) =>
        new Promise((done) => {
          let t;
          const end = setTimeout(finish, max);
          const mo = new MutationObserver(() => (clearTimeout(t), (t = setTimeout(finish, ms))));
          function finish() {
            mo.disconnect();
            clearTimeout(end);
            done();
          }
          mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
          t = setTimeout(finish, ms);
        }),
      [ms, max],
    )
    .catch(() => {});
  await page.evaluate(() => document.fonts?.ready.then(() => {})).catch(() => {});
}

/** The page patches, for pages on these hosts only (a sign-in page elsewhere is left exactly as it is). */
export function patchesFor(hosts) {
  return `(() => { const h = location.hostname.toLowerCase(); if (!${JSON.stringify(hosts)}.some((p) => (p.startsWith("*.") ? h === p.slice(2) || h.endsWith(p.slice(1)) : h === p))) return;\n${bundles().patches}\n})();`;
}

/** Keeps the files a page loads (with its cookies), like the extension's copies. */
export function recorder(maxTotal = MAX_TOTAL) {
  const rec = { loaded: new Map(), total: 0, watch };
  function watch(page) {
    page.on("response", (r) => {
      const type = r.request().resourceType();
      if (!KEEP.has(type) || r.status() !== 200) return;
      if (Number(r.headers()["content-length"] ?? 0) > MAX_FILE) return;
      rec.loaded.set(
        r.url(),
        r
          .body()
          .then((buf) => {
            if (buf.length > MAX_FILE || rec.total + buf.length > maxTotal) return null;
            rec.total += buf.length;
            return { buf, mime: (r.headers()["content-type"] ?? "").split(";")[0].trim().toLowerCase() || "application/octet-stream", type };
          })
          .catch(() => null),
      );
    });
  }
  return rec;
}

/** The page as it is now, as a capture: { url, title, viewport, html, scroll, files, missing }. */
export async function serialize(page, rec) {
  await page.evaluate(bundles().page);
  const raw = await page.evaluate(() => globalThis[Symbol.for("carmia.serverCapture")].capture());

  // Cross-origin stylesheets: from what the page loaded, else fetched now (public addresses only).
  const fetchFile = async (u) => {
    const hit = await rec.loaded.get(u);
    if (hit) return hit;
    let parsed;
    try {
      parsed = new URL(u);
    } catch {
      return null;
    }
    if (!/^https?:$/.test(parsed.protocol) || (!ALLOW_PRIVATE && !(await isPublic(parsed.hostname)))) return null;
    try {
      const r = await page.context().request.get(u, { timeout: 20_000, maxRedirects: 3, failOnStatusCode: false });
      if (!r.ok()) return null;
      const buf = await r.body();
      if (buf.length > MAX_FILE || rec.total + buf.length > MAX_TOTAL) return null;
      rec.total += buf.length;
      return { buf, mime: (r.headers()["content-type"] ?? "").split(";")[0].trim().toLowerCase() || "application/octet-stream" };
    } catch {
      return null;
    }
  };
  const sheets = {};
  for (const href of raw.sheets ?? []) {
    const f = await fetchFile(href);
    if (f) sheets[href] = f.buf.toString("utf8");
  }
  const done = await page.evaluate(([html, sheets]) => globalThis[Symbol.for("carmia.serverCapture")].finish(html, sheets), [raw.html, sheets]);

  // The files: everything the screen loads, plus files the page loaded that the html mentions some other way.
  const urls = new Set(done.urls);
  for (const u of rec.loaded.keys()) if (!urls.has(u) && (done.html.includes(u) || done.html.includes(u.replace(/&/g, "&amp;")))) urls.add(u);
  const files = [];
  let missing = 0;
  for (const [u, data] of Object.entries(raw.blobs ?? {})) {
    const f = dataUrlFile(data);
    if (f) files.push({ url: u, mime: f.mime, data: f.buf.toString("base64") });
  }
  const queue = [...urls];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let u = queue.shift(); u !== undefined; u = queue.shift()) {
        if (u.startsWith("data:")) {
          if (u.length < 2048) continue; // small inline icons stay inline
          const f = dataUrlFile(u);
          if (f) files.push({ url: u, mime: f.mime, data: f.buf.toString("base64") });
          continue;
        }
        const f = await fetchFile(u);
        if (f) files.push({ url: u, mime: f.mime, data: f.buf.toString("base64") });
        else missing++;
      }
    }),
  );
  missing += new Set((done.html.match(/blob:https?:\/\/[^"'\s)<>&]+/g) ?? []).filter((u) => !(u in (raw.blobs ?? {})))).size;
  return {
    url: raw.url,
    title: raw.title,
    viewport: raw.viewport,
    html: done.html,
    scroll: raw.scroll,
    files,
    missing,
  };
}

export async function recapture(getBrowser, { url, allowedHosts, session, viewport, scroll }) {
  const { patches } = bundles();
  const target = new URL(url);
  if (target.protocol !== "https:" && !(ALLOW_PRIVATE && target.protocol === "http:")) throw Object.assign(new Error("Only https:// screens can be recaptured from the server."), { status: 422 });
  // The screen's own host is not added: a screen off the app's sites is refused below.
  const hosts = (allowedHosts ?? []).length ? appHosts("about:blank", allowedHosts) : [target.hostname];
  if (!hostMatches(target.hostname, hosts)) throw Object.assign(new Error(`${target.hostname} isn't one of this app connection's sites.`), { status: 422 });

  const vp = sizeOf(viewport);
  const ctx = await (await getBrowser()).newContext({
    ...(!ALLOW_PRIVATE && (await guardedContextOptions())),
    viewport: vp,
    deviceScaleFactor: 1,
    acceptDownloads: false,
    reducedMotion: "reduce",
    locale: "en-US",
    ...(session && { storageState: session }),
  });
  let signedOutAt = null;
  try {
    await ctx.route("**/*", async (route) => {
      const req = route.request();
      let u;
      try {
        u = new URL(req.url());
      } catch {
        return route.abort();
      }
      if (u.protocol === "data:" || u.protocol === "blob:") return route.continue();
      if (u.protocol !== "https:" && u.protocol !== "http:") return route.abort();
      const host = u.hostname.replace(/^\[|\]$/g, "");
      // The page stays on the app's sites (a redirect to a sign-in site elsewhere is seen as signed out, below).
      if (req.isNavigationRequest() && req.frame() === req.frame().page()?.mainFrame() && !hostMatches(host, hosts)) {
        signedOutAt = u.toString();
        return route.abort();
      }
      if (!(await isPublic(host))) return route.abort();
      return route.continue();
    });
    await ctx.addInitScript(patches);

    const files = recorder();
    const page = await ctx.newPage();
    files.watch(page);

    await page.goto(target.toString(), { waitUntil: "domcontentloaded", timeout: 45_000 }).catch((e) => {
      if (!signedOutAt) throw Object.assign(new Error(`Couldn't open ${target.host}: ${String(e?.message ?? e).split("\n")[0].slice(0, 200)}`), { status: 422 });
    });
    if (signedOutAt) return { signedIn: false, url: signedOutAt };
    await settle(page);
    await quiet(page);
    if (signedOutAt || (await signInState(page, hosts)) === "out") return { signedIn: false, url: signedOutAt ?? page.url() };
    if (scroll && (scroll.x || scroll.y)) {
      await page.evaluate(([x, y]) => window.scrollTo(x, y), [Math.round(scroll.x || 0), Math.round(scroll.y || 0)]).catch(() => {});
      await quiet(page, 400, 3000);
    }

    return { signedIn: true, ...(await serialize(page, files)), session: keepHosts(await ctx.storageState(), hosts) };
  } finally {
    await ctx.close().catch(() => {});
  }
}
