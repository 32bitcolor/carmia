import type { Page } from "@playwright/test";

/**
 * Wait until nothing on the page is fading: axe measures half-transparent text as low contrast, and browsers take
 * different times to get there. Blocks still waiting to be scrolled to (fully transparent) are fine.
 */
export async function steady(page: Page) {
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __cfFade?: { at: string; since: number } };
      let at = "";
      let fading = false;
      for (const e of document.querySelectorAll<HTMLElement>("body *")) {
        const o = getComputedStyle(e).opacity;
        if (o === "1" || o === "0" || o === "") continue;
        at += `${o} `;
      }
      // Some things are meant to be half transparent: steady is when none of it is changing any more.
      const now = performance.now();
      if (w.__cfFade?.at !== at) (w.__cfFade = { at, since: now }), (fading = true);
      return !fading && now - w.__cfFade!.since > 350;
    },
    null,
    { timeout: 10_000, polling: 100 },
  );
}
