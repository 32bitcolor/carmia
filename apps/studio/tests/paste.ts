import type { Locator } from "@playwright/test";

/** Paste these into a field. Firefox empties the clipboard of an event a page makes, so it's set on the event itself. */
export const paste = (field: Locator, data: { text: string; html?: string }) =>
  field.evaluate((el, { text, html }) => {
    const d = new DataTransfer();
    if (html) d.setData("text/html", html);
    d.setData("text/plain", text);
    const e = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(e, "clipboardData", { value: d });
    el.dispatchEvent(e);
  }, data);
