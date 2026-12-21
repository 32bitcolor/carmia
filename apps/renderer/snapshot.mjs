// A Carmia Capture screen (cf-capture/1, rendered with its files inlined as data: URLs) as the person saw it:
// a JPEG of the viewport at the captured scroll positions, plus an outline of what's visible (text, controls,
// their data-cf ids and boxes) so an assistant can talk about and later edit specific elements.
// The page gets no network at all (every request is aborted; data: URLs never reach the network), and the
// document carries a script-src 'none' CSP and has had every script removed before it gets here.

/** @param {() => Promise<import("playwright-core").Browser>} getBrowser */
/** png + scale (1–2): a lossless, high-density image (Save as image); otherwise a JPEG for an assistant to look at. */
export async function snapshot(getBrowser, { html, viewport, scroll = [], mark = null, png = false, scale = 1 }) {
  const width = Math.max(320, Math.min(2560, Math.round(viewport?.width ?? 1280)));
  const height = Math.max(240, Math.min(2560, Math.round(viewport?.height ?? 800)));
  const ctx = await (await getBrowser()).newContext({ viewport: { width, height }, deviceScaleFactor: Math.max(1, Math.min(2, Number(scale) || 1)), reducedMotion: "reduce", serviceWorkers: "block" });
  try {
    await ctx.route("**/*", (r) => r.abort());
    const page = await ctx.newPage();
    await page.setContent(String(html), { waitUntil: "load", timeout: 20_000 });
    await page.evaluate(() => document.fonts.ready).catch(() => {});
    return await page.evaluate(
      ({ scroll, mark }) => {
        const find = (root, cf) => {
          const hit = root.querySelector(`[data-cf="${cf}"]`);
          if (hit) return hit;
          for (const el of root.querySelectorAll("*")) {
            const inner = el.shadowRoot && find(el.shadowRoot, cf);
            if (inner) return inner;
          }
          return null;
        };
        for (const s of scroll) {
          if (s.cf === "0") window.scrollTo(s.x, s.y);
          else {
            const el = find(document, s.cf);
            if (el) (el.scrollLeft = s.x), (el.scrollTop = s.y);
          }
        }
        // What's visible: text-bearing leaves and controls inside the viewport (light and shadow DOM).
        const vw = innerWidth, vh = innerHeight, items = [];
        const visible = (el, r) => {
          if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) return false;
          const cs = getComputedStyle(el);
          return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
        };
        const own = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim();
        const CONTROL = /^(A|BUTTON|INPUT|SELECT|TEXTAREA|IMG|SUMMARY|LABEL)$/;
        const walk = (root) => {
          for (const el of root.querySelectorAll("[data-cf]")) {
            const tag = el.tagName;
            const role = el.getAttribute("role");
            const control = CONTROL.test(tag) || /^(button|link|tab|menuitem|checkbox|radio|switch|option|combobox|textbox)$/.test(role ?? "");
            let text = control ? (el.getAttribute("aria-label") || (el.innerText ?? "").replace(/\s+/g, " ").trim() || el.getAttribute("title") || el.getAttribute("alt") || el.getAttribute("placeholder") || el.value || "") : own(el);
            if (!text && !control) continue;
            const r = el.getBoundingClientRect();
            if (!visible(el, r)) continue;
            const kind = role || (tag === "INPUT" ? `input:${el.type}` : tag.toLowerCase());
            const extra = tag === "INPUT" && (el.type === "checkbox" || el.type === "radio") ? (el.checked ? " [checked]" : " [unchecked]") : "";
            items.push({ cf: el.getAttribute("data-cf"), kind, text: String(text).slice(0, 160) + extra, box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] });
            if (items.length >= 400) return;
          }
          for (const el of root.querySelectorAll("*")) if (el.shadowRoot) walk(el.shadowRoot);
        };
        walk(document);
        // Controls also hold their text: drop plain-text items that sit inside a listed control.
        const controls = items.filter((i) => /^(a|button|link|tab|menuitem|summary|label|option)$/.test(i.kind));
        const inside = (a, b) => a !== b && a.box[0] >= b.box[0] - 1 && a.box[1] >= b.box[1] - 1 && a.box[0] + a.box[2] <= b.box[0] + b.box[2] + 1 && a.box[1] + a.box[3] <= b.box[1] + b.box[3] + 1;
        const outline = items.filter((i) => !(/^(span|div|p|i|b|strong|em|small)$/.test(i.kind) && controls.some((c) => inside(i, c) && c.text.includes(i.text))));
        let marked = null;
        if (mark) {
          const el = find(document, mark);
          const r = el?.getBoundingClientRect();
          if (r && r.width) {
            marked = [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
            const o = document.createElement("div");
            o.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;border:3px solid #FF7A59;border-radius:6px;box-shadow:0 0 0 3px rgba(255,255,255,.85)`;
            document.documentElement.append(o);
          }
        }
        return { outline, marked, title: document.title };
      },
      { scroll, mark },
    ).then(async (info) => ({ ...info, image: await page.screenshot(png ? { type: "png" } : { type: "jpeg", quality: 75 }) }));
  } finally {
    await ctx.close();
  }
}
