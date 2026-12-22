// The browser the end-to-end scripts drive: Chromium, or BROWSER=firefox / BROWSER=webkit (Safari's engine).
import * as playwright from "@playwright/test";

const name = process.env.BROWSER || "chromium";
if (!["chromium", "firefox", "webkit"].includes(name)) throw new Error(`BROWSER must be chromium, firefox or webkit, not “${name}”.`);
export const browserType = playwright[name];
