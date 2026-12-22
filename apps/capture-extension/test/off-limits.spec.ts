import { expect, test } from "@playwright/test";
import { offLimits } from "../src/siteAccess";

test("pages Chrome keeps extensions off are known, with a reason", () => {
  for (const u of ["https://chromewebstore.google.com/detail/carmia-capture/eiabknnkokgegkmfanjjmbjkmbgpkfii", "https://chrome.google.com/webstore/devconsole", "chrome://extensions/", "about:blank", "edge://settings", "view-source:https://example.com", "file:///home/a.html", "chrome-extension://abc/popup.html", "", undefined]) expect(offLimits(u), String(u)).toBeTruthy();
  for (const u of ["https://web.carmia.io/", "http://10.0.1.5:8080/admin", "https://chrome.google.com/other", "https://google.com/"]) expect(offLimits(u), u).toBeNull();
  expect(offLimits("https://chromewebstore.google.com/")).toMatch(/Chrome Web Store/);
});
