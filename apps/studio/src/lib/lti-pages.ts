import "server-only";
import { escapeAttr } from "./escape";

/* Small self-contained pages for LTI launches (inside an LMS, often in an iframe). */

// LMSs show tools in an iframe on their own domain (which may not be the issuer's), so these pages can be framed anywhere.
export const LTI_HEADERS = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer", "content-security-policy": "frame-ancestors *" };

const STYLE = `:root { color-scheme: light dark; --ink: #1c1d22; --muted: #5c5f6a; --line: #d6d8de; --accent: #1f4fd8; --bg: #f6f7f9; --card: #fff; }
@media (prefers-color-scheme: dark) { :root { --ink: #eceef2; --muted: #a9adb8; --line: #3a3d45; --accent: #7fa2ff; --bg: #16181d; --card: #1f2228; } }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 1.5rem; font: 1rem/1.5 system-ui, sans-serif; color: var(--ink); background: var(--bg); }
main { width: 100%; max-width: 34rem; background: var(--card); border: 1px solid var(--line); border-radius: 0.875rem; padding: 1.75rem; }
h1 { font-size: 1.375rem; line-height: 1.25; margin: 0 0 0.5rem; }
p { margin: 0 0 1rem; color: var(--muted); }
ul { list-style: none; margin: 1rem 0 0; padding: 0; display: grid; gap: 0.5rem; }
label.opt { display: flex; gap: 0.75rem; align-items: center; padding: 0.7rem 0.85rem; border: 1px solid var(--line); border-radius: 0.6rem; cursor: pointer; }
label.opt:has(input:checked) { border-color: var(--accent); }
label.opt small { display: block; color: var(--muted); }
input:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
button { margin-top: 1.25rem; font: inherit; font-weight: 600; padding: 0.6rem 1.1rem; border: 0; border-radius: 0.5rem; background: var(--accent); color: #fff; cursor: pointer; }
@media (prefers-color-scheme: dark) { button { color: #0b1020; } }`;

function ltiPage(title: string, body: string, status = 200) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><meta name="robots" content="noindex" /><title>${escapeAttr(title)}</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`,
    { status, headers: LTI_HEADERS },
  );
}

export const ltiError = (message: string, status = 400) => ltiPage("Can't open this activity", `<h1>Can't open this activity</h1><p role="alert">${escapeAttr(message)}</p>`, status);

/** A form the browser posts on its own (LTI hands messages over as form posts). */
export function autoPost(url: string, fields: Record<string, string>, label = "Continue") {
  const inputs = Object.entries(fields).map(([k, v]) => `<input type="hidden" name="${escapeAttr(k)}" value="${escapeAttr(v)}" />`).join("");
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>Carmia</title><style>${STYLE}</style></head><body><main><form id="f" method="post" action="${escapeAttr(url)}">${inputs}<p>One moment…</p><noscript><button type="submit">${escapeAttr(label)}</button></noscript></form></main><script>document.getElementById("f").submit();</script></body></html>`,
    { headers: { ...LTI_HEADERS, "content-security-policy": "frame-ancestors *; script-src 'unsafe-inline'" } },
  );
}

export function pickerPage(token: string, packages: { id: string; title: string; version: number; publishedAt: Date }[]) {
  if (!packages.length)
    return ltiPage(
      "No courses yet",
      `<h1>No courses to add yet</h1><p>Nothing has been published for LMSs. In Carmia, open a course and choose <b>Export → LMS link (LTI)</b>, then come back here.</p>`,
    );
  const items = packages
    .map((p, i) => `<li><label class="opt"><input type="radio" name="package" value="${escapeAttr(p.id)}" ${i === 0 ? "checked" : ""} required /><span>${escapeAttr(p.title)}<small>Version ${p.version} · published ${p.publishedAt.toISOString().slice(0, 10)}</small></span></label></li>`)
    .join("");
  return ltiPage(
    "Choose a course",
    `<h1>Choose a course</h1><p>Learners will open it here, and their result goes to your gradebook.</p><form method="post" action="/api/lti/deeplink"><input type="hidden" name="ctx" value="${escapeAttr(token)}" /><fieldset style="border:0;padding:0;margin:0"><legend class="sr" style="position:absolute;left:-9999px">Courses</legend><ul>${items}</ul></fieldset><button type="submit">Add course</button></form>`,
  );
}
