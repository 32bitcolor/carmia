import { expect, test } from "@playwright/test";

/** Passwords guessed all at once count one by one: the limit holds however fast they come. */
test("a burst of sign-ins can't get past the limit", async ({ page }) => {
  await page.goto("/login");
  const email = `nobody-${Date.now().toString(36)}@example.com`;
  const said = await page.evaluate(async (email) => {
    const form = document.querySelector<HTMLFormElement>("form:has(#password)")!;
    return Promise.all(
      Array.from({ length: 60 }, async (_, i) => {
        const body = new FormData(form);
        body.set("email", email);
        body.set("password", `guess-${i}`);
        const text = await (await fetch("/login", { method: "POST", body })).text();
        return text.includes("Email or password is incorrect") ? "checked" : /Too many (attempts|failed sign-ins)/.test(text) ? "refused" : "other";
      }),
    );
  }, email);
  const count = (w: string) => said.filter((x) => x === w).length;
  console.log(`checked ${count("checked")}, refused ${count("refused")}, other ${count("other")}`);
  expect(count("other")).toBe(0);
  expect(count("checked")).toBeLessThanOrEqual(10);
  expect(count("refused")).toBeGreaterThan(0);
});
