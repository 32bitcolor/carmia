import { expect, test } from "@playwright/test";
import { type About, type Entry, LOG_DAYS, logText, prune, tidy } from "../src/activity-log";

const about: About = { version: "1.2.3", store: true, browser: "Google Chrome 140", system: "macOS", server: "https://learn.acme.test", allSites: false, shortcut: "Alt+Shift+C", settings: [], session: null };

test("private things never get into the log", () => {
  const cases: [string, string][] = [
    ["https://app.acme.com/users/ada%40acme.com?token=s3cret#x", "https://app.acme.com/…"],
    ["https://cdn.acme.com/fonts/inter.woff2?sig=abc", "https://cdn.acme.com/….woff2"],
    ["https://app.acme.com/", "https://app.acme.com"],
    ["blob:https://app.acme.com/1f0c-22", "https://app.acme.com/…"],
    ["failed (https://ada:pw@app.acme.com/x) then stopped", "failed (https://app.acme.com/…) then stopped"],
    ["Bearer cf_abcdef123456 was refused", "Bearer … was refused"],
    ["token cf_abcdef123456", "token cf_…"],
    ["connected as ada.lovelace+x@acme.co.uk", "connected as (email)"],
    ["The collection “Payroll 2026” is full", "The collection “…” is full"],
    [`data:image/png;base64,${"A".repeat(90)} broke`, "data:… broke"],
    [`key ${"a1B2".repeat(16)}`, "key …"],
  ];
  for (const [raw, want] of cases) expect(tidy(raw)).toBe(want);
  expect(tidy("x ".repeat(5000)).length).toBeLessThanOrEqual(400);
});

test("sites are numbered unless asked for, wherever they're named", () => {
  const t = Date.now();
  const log: Entry[] = [
    { t, l: "info", e: "Capture session started", d: "site: https://app.acme.com" },
    { t, l: "warn", e: "A file couldn't be copied", d: "file: https://cdn.acme.net:8443/….woff2 (answered 403)" },
    { t, l: "error", e: "Couldn't do that", d: "message: Carmia Capture needs access to app.acme.com, 10.0.1.5:8080., error: TypeError: x (at content.js:1:22)" },
    { t, l: "error", e: "Carmia refused a request", d: "message: Only starts from (https://learn.acme.test)." },
  ];
  const out = logText(log, about, { sites: false });
  expect(out).not.toMatch(/acme|10\.0\.1\.5/);
  expect(out).toContain("site: https://site-1");
  expect(out).toContain("https://site-2/….woff2 (answered 403)");
  expect(out).toContain("needs access to site-1, site-3.");
  expect(out).toContain("(at content.js:1:22)");
  expect(out).toContain("https://your-carmia");
  expect(out).toContain("another server, over https");
  const named = logText(log, about, { sites: true });
  for (const s of ["app.acme.com", "cdn.acme.net:8443", "learn.acme.test"]) expect(named).toContain(s);
});

test("it stays small, and forgets after a week", () => {
  const now = Date.now();
  const all: Entry[] = Array.from({ length: 2000 }, (_, i) => ({ t: now - i * 1000, l: "info" as const, e: `${i}` })).reverse();
  expect(prune(all, now)).toHaveLength(600);
  expect(prune(all, now).at(-1)!.e).toBe("0");
  expect(prune([{ t: now - (LOG_DAYS + 0.1) * 86_400_000, l: "info", e: "old" }], now)).toEqual([]);
});
