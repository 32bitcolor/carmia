import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { settled } from "./steady.ts";

// AI connections: terminal setup for Claude Code and Codex (browser sign-in or a personal
// token), with this server's MCP URL in every command, and the token panel's Codex setup.
// Only Chromium asks for these (and lets a test read the clipboard back).
const asks = !process.env.BROWSER || process.env.BROWSER === "chromium";
test.use({ permissions: asks ? ["clipboard-read", "clipboard-write"] : [] });

test("terminal setup for Claude Code and Codex", async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.goto("/settings/connections");
  await page.waitForLoadState("networkidle");
  const card = page.getByRole("region", { name: /Connect from the terminal/ });
  const mcp = (await page.locator("code").first().textContent())!.trim();
  expect(mcp).toMatch(/\/mcp$/);

  // Claude Code (default tab).
  await expect(card.getByRole("tab", { name: "Claude Code" })).toHaveAttribute("aria-selected", "true");
  await expect(card.getByLabel("Claude Code: add Carmia", { exact: true })).toHaveText(`claude mcp add --transport http --scope user carmia ${mcp}`);
  await expect(card.getByText("/mcp", { exact: true })).toBeVisible();
  await expect(card.getByLabel("Claude Code: add Carmia with a token")).toContainText('--header "Authorization: Bearer YOUR_TOKEN"');

  // Codex, by keyboard.
  await card.getByRole("tab", { name: "Claude Code" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(card.getByRole("tab", { name: "Codex" })).toBeFocused();
  await expect(card.getByLabel("Codex: add Carmia")).toHaveText(`codex mcp add carmia --url ${mcp}`);
  await expect(card.getByLabel("Codex: sign in")).toHaveText("codex mcp login carmia");
  await expect(card.getByLabel("Codex: config.toml")).toContainText(`url = "${mcp}"`);
  await expect(card.getByLabel("Codex: config.toml")).toContainText('bearer_token_env_var = "CARMIA_TOKEN"');

  // Copy works.
  await card.getByLabel("Codex: sign in").locator("..").getByRole("button", { name: "Copy" }).click();
  // (WebKit lets no test read the clipboard back.)
  if (process.env.BROWSER !== "webkit") await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("codex mcp login carmia");

  await page.waitForTimeout(200);
  const axe = await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => `${v.id} ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);

  // A new token shows ready-made commands for both tools.
  await page.fill("#t-name", `Terminal ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create token')");
  const status = page.getByRole("status").filter({ hasText: "won’t be shown again" });
  await expect(status).toContainText("claude mcp add --transport http --scope user carmia");
  await expect(status).toContainText('export CARMIA_TOKEN="cf_');
  await expect(status).toContainText("[mcp_servers.carmia]");
  void baseURL;
});
