// The browser the end-to-end scripts drive: Chromium, or BROWSER=firefox / BROWSER=webkit (Safari's engine).
import * as playwright from "@playwright/test";

const name = process.env.BROWSER || "chromium";
if (!["chromium", "firefox", "webkit"].includes(name)) throw new Error(`BROWSER must be chromium, firefox or webkit, not “${name}”.`);
export const browserType = playwright[name];

/** Loads cut off by leaving the page (prefetches, mostly), which Firefox and WebKit report as page errors. Not Carmia's. */
export const cutOff = (e) => process.env.BROWSER && process.env.BROWSER !== "chromium" && /NetworkError when attempting to fetch|_rsc=\S+ due to access control checks|\bLoad failed$/.test(String(e?.message ?? e));
