// Brand scraping: open a public page in headless Chromium and read what its
// brand looks like (colours by area, CTA buttons, links, fonts, @font-face
// files, logo). Returns SiteFacts (packages/brand/src/site.ts).
//
// Safety: the studio vets the URL first, and here every request the page makes
// (redirects, subresources) is checked so nothing reaches a private address.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const MAX_CSS = 3_000_000;

function isPrivate(ip) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivate(v6.slice(7));
  return v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith("ff");
}

const hostOk = new Map();
async function allowed(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol === "data:" || u.protocol === "blob:") return true;
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (hostOk.has(host)) return hostOk.get(host);
  let ok = false;
  if (isIP(host)) ok = !isPrivate(host);
  else {
    const addrs = await lookup(host, { all: true }).catch(() => []);
    ok = addrs.length > 0 && !addrs.some((a) => isPrivate(a.address));
  }
  if (hostOk.size > 2000) hostOk.clear();
  hostOk.set(host, ok);
  return ok;
}

/** Custom properties on :root/html and @font-face rules, from raw stylesheet text. */
function readCss(css, base) {
  const vars = [];
  const faces = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of text.matchAll(/(?:^|[}\s,])(?::root|html)(?:\[[^\]]*\])?\s*\{([^}]*)\}/g)) {
    for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) vars.push({ name: d[1], value: d[2].trim() });
  }
  for (const m of text.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const block = m[1];
    const family = block.match(/font-family\s*:\s*([^;]+)/)?.[1]?.trim().replace(/^["']|["']$/g, "");
    if (!family) continue;
    const srcs = [...block.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)\s*(?:format\(\s*["']?([\w-]+)["']?\s*\))?/g)];
    const best = srcs.find((s) => /woff2/.test(s[2] ?? s[1])) ?? srcs.find((s) => /woff/.test(s[2] ?? s[1])) ?? srcs[0];
    if (!best || best[1].startsWith("data:")) continue;
    let src;
    try {
      src = new URL(best[1], base).href;
    } catch {
      continue;
    }
    faces.push({ family, src, weight: block.match(/font-weight\s*:\s*([^;]+)/)?.[1]?.trim() ?? "400", style: /font-style\s*:\s*italic/.test(block) ? "italic" : "normal" });
  }
  return { vars, faces };
}

/** Runs inside the page. Keep it self-contained (no closures). */
function extract() {
  const vw = innerWidth;
  const vh = innerHeight;
  const depth = vh * 3;
  const transparent = (c) => !c || c === "transparent" || /rgba?\([^)]*,\s*0(\.0+)?\)$/.test(c) || /\/\s*0\)$/.test(c);
  const bgOf = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (!transparent(c)) return c;
    }
    return "rgb(255, 255, 255)";
  };
  const lum = (c) => {
    const m = c.match(/[\d.]+/g);
    if (!m) return 1;
    const [r, g, b] = m.slice(0, 3).map((v) => {
      const s = Number(v) / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const visibleArea = (r) => Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, depth) - Math.max(r.top, 0));
  const shown = (cs) => cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.1;

  const colors = new Map();
  const add = (value, area, kind) => {
    if (transparent(value) || area <= 0) return;
    const k = `${kind}|${value}`;
    colors.set(k, (colors.get(k) ?? 0) + area);
  };
  const all = [...document.body.querySelectorAll("*")].slice(0, 6000);
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > depth || r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el);
    if (!shown(cs)) continue;
    // Fixed overlays (cookie banners, chat widgets) say nothing about the brand's layout.
    if (cs.position === "fixed" && !el.matches("header, header *, nav, nav *, [role=banner], [role=banner] *")) continue;
    add(cs.backgroundColor, visibleArea(r), "bg");
    let chars = 0;
    for (const n of el.childNodes) if (n.nodeType === 3) chars += n.textContent.trim().length;
    if (chars) add(cs.color, chars * parseFloat(cs.fontSize) ** 2 * 0.5, "text");
    if (parseFloat(cs.borderTopWidth) >= 2 && !transparent(cs.borderTopColor)) add(cs.borderTopColor, r.width * parseFloat(cs.borderTopWidth), "border");
  }

  // Call-to-action buttons: filled, button-sized, standing out from what's behind them.
  const buttons = [];
  for (const el of document.querySelectorAll("a, button, [role=button], input[type=submit]")) {
    const r = el.getBoundingClientRect();
    if (r.top > depth || r.bottom < 0 || r.height < 28 || r.height > 96 || r.width < 56 || r.width > 480) continue;
    const cs = getComputedStyle(el);
    if (!shown(cs)) continue;
    // The fill may be painted by a pseudo-element or an inner element covering the button.
    let fill = cs.backgroundColor;
    if (transparent(fill)) {
      const inner = [getComputedStyle(el, "::before").backgroundColor, getComputedStyle(el, "::after").backgroundColor];
      const child = el.firstElementChild;
      if (child) {
        const cr = child.getBoundingClientRect();
        if (cr.width * cr.height >= r.width * r.height * 0.8) inner.push(getComputedStyle(child).backgroundColor);
      }
      fill = inner.find((c) => !transparent(c)) ?? fill;
    }
    if (transparent(fill)) continue;
    const behind = el.parentElement ? bgOf(el.parentElement) : "rgb(255, 255, 255)";
    if (fill === behind) continue;
    const text = (el.innerText || el.value || "").trim().replace(/\s+/g, " ");
    if (text.length < 2 || text.length > 40) continue;
    // Consent banners and floating widgets aren't the brand's buttons.
    if (/cookie|consent|accept all|reject|privacy settings|manage preferences/i.test(text)) continue;
    const banner = el.closest('[id*=cookie i], [class*=cookie i], [id*=consent i], [class*=consent i], [id*=onetrust i], [class*=onetrust i], [aria-modal="true"], [role="dialog"]');
    // (Sites often flag <body> or a page wrapper with "cookie…" classes; only a real banner counts.)
    if (banner && banner !== document.body && banner !== document.documentElement && banner.getBoundingClientRect().height < vh) continue;
    // Floating widgets are fixed boxes; a fixed full-width bar at the top is the site header.
    let floating = false;
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      if (getComputedStyle(e).position !== "fixed") continue;
      const b = e.getBoundingClientRect();
      const topBar = b.top <= 10 && b.width >= vw * 0.8 && b.height <= 200;
      if (!topBar && !e.matches("header, nav, [role=banner]")) floating = true;
    }
    if (floating) continue;
    const inHeader = !!el.closest("header, nav, [role=banner]");
    buttons.push({ bg: fill, fg: cs.color, radius: Math.min(parseFloat(cs.borderTopLeftRadius) || 0, 999), text, area: r.width * r.height * (r.top < vh ? 1.5 : 1) * (inHeader ? 1.3 : 1), family: cs.fontFamily });
  }
  buttons.sort((a, b) => b.area - a.area);

  const links = new Map();
  for (const a of document.querySelectorAll("main a, article a, p a, footer a, a")) {
    const cs = getComputedStyle(a);
    if (!shown(cs) || !transparent(cs.backgroundColor) || !a.textContent.trim()) continue;
    if (a.closest("nav, header, [role=banner]")) continue;
    links.set(cs.color, (links.get(cs.color) ?? 0) + 1);
  }

  const headings = [];
  for (const h of document.querySelectorAll("h1, h2, h3")) {
    const r = h.getBoundingClientRect();
    const cs = getComputedStyle(h);
    if (!shown(cs) || r.width < 2 || !h.textContent.trim()) continue;
    headings.push({ tag: h.tagName.toLowerCase(), family: cs.fontFamily, weight: Number(cs.fontWeight) || 400, color: cs.color, size: parseFloat(cs.fontSize) });
    if (headings.length >= 8) break;
  }

  // Body text: the family used by most paragraph text.
  const fams = new Map();
  let bodyColor = getComputedStyle(document.body).color;
  let best = 0;
  for (const p of [...document.querySelectorAll("p, li")].slice(0, 400)) {
    const cs = getComputedStyle(p);
    const n = p.textContent.trim().length;
    if (!n || !shown(cs)) continue;
    fams.set(cs.fontFamily, (fams.get(cs.fontFamily) ?? 0) + n);
    if (n > best && parseFloat(cs.fontSize) >= 14) (best = n), (bodyColor = cs.color);
  }
  const bodyFamily = [...fams.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? getComputedStyle(document.body).fontFamily;
  const pageBg = transparent(getComputedStyle(document.body).backgroundColor) ? bgOf(document.documentElement) : getComputedStyle(document.body).backgroundColor;

  const headerEl = [...document.querySelectorAll("header, [role=banner], nav")].find((e) => {
    const r = e.getBoundingClientRect();
    return r.top < 200 && r.height > 20 && r.width > vw * 0.5;
  });
  const header = headerEl ? { bg: bgOf(headerEl), color: getComputedStyle(headerEl).color } : undefined;

  // Logo: the best image/svg near the top-left that is, or links to, the home page.
  let logo = null;
  let logoScore = 0;
  for (const el of document.querySelectorAll("img, svg, [class*=logo i], [id*=logo i]")) {
    if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
    if (el.tagName.toLowerCase() === "svg" && el.parentElement?.closest("svg")) continue;
    const r = el.getBoundingClientRect();
    if (r.top > 240 || r.bottom < 0 || r.width < 24 || r.width > 420 || r.height < 12 || r.height > 180) continue;
    const cs = getComputedStyle(el);
    if (!shown(cs)) continue;
    if (!/^(img|svg)$/i.test(el.tagName) && cs.backgroundImage === "none" && !el.querySelector("img, svg")) continue;
    const hint = `${el.getAttribute("class") ?? ""} ${el.id} ${el.getAttribute("alt") ?? ""} ${el.getAttribute("src") ?? ""} ${el.getAttribute("aria-label") ?? ""}`.toLowerCase();
    const home = el.closest("a")?.getAttribute("href");
    let score = 0;
    if (/logo|brand|wordmark/.test(hint)) score += 5;
    if (home && /^(\/|https?:\/\/[^/]+\/?)(#.*)?$|^\.\/?$/.test(home)) score += 4;
    if (el.closest("header, nav, [role=banner]")) score += 3;
    score += Math.max(0, 3 - r.left / 200);
    if (r.width / r.height > 1.5) score += 1;
    if (score > logoScore) (logoScore = score), (logo = el);
  }
  let logoInfo = null;
  if (logo && logoScore >= 5) {
    // Screenshot the element itself (works for <img>, inline SVG and CSS backgrounds alike).
    const target = /^(img|svg)$/i.test(logo.tagName) ? logo : logo.querySelector("img, svg") ?? logo;
    target.setAttribute("data-cf-logo", "1");
    const r = target.getBoundingClientRect();
    logoInfo = { alt: (logo.getAttribute("alt") || logo.getAttribute("aria-label") || target.getAttribute("alt") || "").trim(), width: Math.round(r.width), height: Math.round(r.height), onDark: lum(bgOf(target)) < 0.3 };
  }

  const meta = (sel) => document.querySelector(sel)?.getAttribute("content") ?? undefined;
  const icons = [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="mask-icon"]')].map((l) => ({
    rel: l.getAttribute("rel"),
    href: l.href,
    sizes: l.getAttribute("sizes") ?? "",
    type: l.getAttribute("type") ?? "",
  }));

  return {
    title: document.title,
    siteName: meta('meta[property="og:site_name"]'),
    description: meta('meta[name="description"]') ?? meta('meta[property="og:description"]'),
    themeColor: meta('meta[name="theme-color"]'),
    ogImage: meta('meta[property="og:image"]'),
    colors: [...colors.entries()].map(([k, area]) => ({ kind: k.split("|")[0], value: k.split("|")[1], area: Math.round(area) })).sort((a, b) => b.area - a.area).slice(0, 60),
    buttons: buttons.slice(0, 8),
    links: [...links.entries()].map(([color, count]) => ({ color, count })).sort((a, b) => b.count - a.count).slice(0, 6),
    headings,
    body: { family: bodyFamily, color: bodyColor, bg: pageBg, size: parseFloat(getComputedStyle(document.body).fontSize) },
    header,
    logo: logoInfo,
    icons,
  };
}

/** Scrape one page. `getBrowser` is shared with the preview renderer. */
export async function scrape(getBrowser, { url }) {
  if (!(await allowed(url))) throw new Error("That address isn't public.");
  const ctx = await (await getBrowser()).newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 CourseForgeBot/0.3",
    serviceWorkers: "block",
    acceptDownloads: false,
  });
  const sheets = [];
  let cssBytes = 0;
  try {
    await ctx.route("**/*", async (route) => {
      const req = route.request();
      const type = req.resourceType();
      if (type === "media" || type === "websocket" || type === "eventsource") return route.abort();
      if (!(await allowed(req.url()))) return route.abort("blockedbyclient");
      return route.continue();
    });
    const page = await ctx.newPage();
    // Route handlers don't see redirect hops, so check those after the fact and refuse the page.
    const redirected = [];
    page.on("request", (r) => r.redirectedFrom() && redirected.push(r.url()));
    page.on("response", async (res) => {
      if (res.request().resourceType() !== "stylesheet" || !res.ok() || cssBytes > MAX_CSS) return;
      const text = await res.text().catch(() => "");
      cssBytes += text.length;
      sheets.push({ url: res.url(), text });
    });
    const res = await page.goto(url, { waitUntil: "load", timeout: 30_000 });
    if (!res || res.status() >= 400) throw new Error(`The page answered ${res?.status() ?? "nothing"}.`);
    for (const u of [page.url(), ...redirected]) if (!(await allowed(u))) throw new Error("The page redirected to an address that isn't public.");
    await page.waitForTimeout(1200);
    // Nudge lazy content (sticky headers, deferred hero images) into its settled state.
    await page.evaluate(() => window.scrollTo(0, 400));
    await page.waitForTimeout(300);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);

    const inline = await page.evaluate(() => [...document.querySelectorAll("style")].map((s) => s.textContent ?? "").join("\n"));
    const vars = new Map();
    const fontFaces = [];
    for (const s of [{ url: page.url(), text: inline }, ...sheets]) {
      const r = readCss(s.text, s.url);
      for (const v of r.vars) if (!vars.has(v.name)) vars.set(v.name, v.value);
      fontFaces.push(...r.faces);
    }
    // Resolved values (var() chains, calc) as the browser sees them.
    const names = [...vars.keys()].slice(0, 600);
    const resolved = await page.evaluate((ns) => {
      const cs = getComputedStyle(document.documentElement);
      return ns.map((n) => [n, cs.getPropertyValue(n).trim()]);
    }, names);
    const cssVars = resolved.filter(([n, v]) => v && v.length < 120 && (/^(#|rgb|hsl|oklch|oklab|lab|lch|color\()/i.test(v) || /^--(font|typeface)/.test(n))).map(([name, value]) => ({ name, value }));

    const facts = await page.evaluate(extract);
    const logos = [];
    if (facts.logo) {
      const png = await page.locator("[data-cf-logo]").first().screenshot({ omitBackground: true, type: "png", timeout: 5000 }).catch(() => null);
      if (png) logos.push({ kind: "header", png: png.toString("base64"), alt: facts.logo.alt, width: facts.logo.width, height: facts.logo.height, onDark: facts.logo.onDark });
    }
    for (const i of facts.icons) {
      const size = Number(i.sizes.split("x")[0]) || (i.rel === "apple-touch-icon" ? 180 : 32);
      if (i.rel === "apple-touch-icon") logos.push({ kind: "apple-touch", src: i.href, width: size, height: size });
      else if (/svg/.test(i.type) || /\.svg(\?|$)/.test(i.href)) logos.push({ kind: "svg-icon", src: i.href, width: 512, height: 512 });
      else logos.push({ kind: "icon", src: i.href, width: size, height: size });
    }
    if (facts.ogImage) logos.push({ kind: "og", src: new URL(facts.ogImage, page.url()).href, width: 1200, height: 630 });
    const shot = await page.screenshot({ type: "jpeg", quality: 70, clip: { x: 0, y: 0, width: 1440, height: 900 } });

    const seen = new Set();
    return {
      url: page.url(),
      title: facts.title,
      siteName: facts.siteName,
      description: facts.description,
      themeColor: facts.themeColor,
      cssVars,
      colors: facts.colors,
      buttons: facts.buttons,
      links: facts.links,
      headings: facts.headings,
      body: facts.body,
      header: facts.header,
      fontFaces: fontFaces.filter((f) => !seen.has(f.src) && seen.add(f.src)).slice(0, 60),
      logos,
      screenshot: shot.toString("base64"),
    };
  } finally {
    await ctx.close();
  }
}
