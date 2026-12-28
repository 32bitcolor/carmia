// The browser the end-to-end scripts drive: Chromium, or BROWSER=firefox / BROWSER=webkit (Safari's engine).
import * as playwright from "@playwright/test";

const name = process.env.BROWSER || "chromium";
if (!["chromium", "firefox", "webkit"].includes(name)) throw new Error(`BROWSER must be chromium, firefox or webkit, not “${name}”.`);
export const browserType = { chromium: playwright.chromium, firefox: playwright.firefox, webkit: playwright.webkit }[name];

/** Loads cut off by leaving the page (prefetches, mostly), which Firefox and WebKit report as page errors. Not Carmia's. */
export const cutOff = (e) => process.env.BROWSER && process.env.BROWSER !== "chromium" && /NetworkError when attempting to fetch|Error in input stream|^\/(localhost|127\.0\.0\.1)\S* due to access control checks|^Fetch API cannot load http:\s?\/+localhost\S* due to access control checks|\bLoad failed$/.test(String(e?.message ?? e));

// APPEARANCE=dark: every page is on a device set to dark, where the studio is dark too.
if (process.env.APPEARANCE === "dark") {
  const launch = browserType.launch.bind(browserType);
  browserType.launch = async (options) => {
    const browser = await launch(options);
    const newContext = browser.newContext.bind(browser);
    browser.newContext = (o) => newContext({ colorScheme: "dark", ...o });
    return browser;
  };
}
