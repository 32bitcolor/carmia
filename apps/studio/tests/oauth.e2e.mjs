// OAuth 2.1 flow as an MCP host (e.g. Claude.ai) performs it. Studio on :3100, or a hosted one (STUDIO_URL,
// STUDIO_EMAIL, STUDIO_PASSWORD). Usage: node tests/oauth.e2e.mjs [screenshot dir]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
import { createHash, randomBytes } from "node:crypto";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const email = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const password = process.env.STUDIO_PASSWORD ?? "dev-password-123";
const log = (...a) => console.log(...a);
let failed = 0;
const check = (ok, what) => { console.log(ok ? "  ✓" : "  ✗", what); if (!ok) failed++; };
// A name of its own, so revoking it at the end can't touch anyone's real Claude connection on a shared server.
const APP = `Claude e2e ${Date.now().toString(36)}`;
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const form = (o) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o).toString() });

// 1–3 discovery
const unauth = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
const rm = unauth.headers.get("www-authenticate").match(/resource_metadata="([^"]+)"/)[1];
const prm = await (await fetch(rm)).json();
const asm = await (await fetch(`${prm.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json();
log("1 discovery:", unauth.status, "→", prm.resource, "| AS endpoints:", Object.keys(asm).filter((k) => k.endsWith("endpoint")).join(","), "| PKCE:", asm.code_challenge_methods_supported);
check(unauth.status === 401 && prm.resource && asm.registration_endpoint && asm.code_challenge_methods_supported?.includes("S256"), "an unauthenticated /mcp points to the metadata; PKCE S256 is offered");

// 4 registration
const reg = await (await fetch(asm.registration_endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: APP, redirect_uris: [CALLBACK] }) })).json();
const badReg = await fetch(asm.registration_endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "x", redirect_uris: ["http://evil.example/cb"] }) });
log("2 registered:", reg.client_id, "| http non-localhost redirect rejected:", badReg.status);
check(!!reg.client_id && badReg.status === 400, "dynamic registration works; an http redirect to another host is refused");

// 5 authorize in a browser (sign in → consent → allow), capturing the redirect to the callback
const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const authUrl = `${asm.authorization_endpoint}?${new URLSearchParams({ response_type: "code", client_id: reg.client_id, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256", state: "xyz", scope: "courses", resource: prm.resource })}`;
const b = await browserType.launch(); const ctx = await b.newContext(); const page = await ctx.newPage();
let captured = null;
await ctx.route("https://claude.ai/**", (route) => { captured = route.request().url(); route.fulfill({ status: 200, body: "ok" }); });
await page.goto(authUrl);
log("3 redirected to sign-in:", page.url().includes("/login?next="));
check(page.url().includes("/login?next="), "authorize sends a signed-out person to sign in first");
await page.fill("#email", email); await page.fill("#password", password); await page.click("button:has-text('Sign in')");
await page.waitForSelector(`text=${APP} wants to access your Carmia`);
check(true, "after signing in, the consent screen names the app");
if (process.argv[2]) await page.screenshot({ path: process.argv[2] + "/consent.png" });
await page.click("button:has-text('Allow')");
await page.waitForTimeout(800);
const cb = new URL(captured);
log("4 callback:", cb.origin + cb.pathname, "| state:", cb.searchParams.get("state"), "| has code:", !!cb.searchParams.get("code"));
check(cb.origin + cb.pathname === CALLBACK && cb.searchParams.get("state") === "xyz" && !!cb.searchParams.get("code"), "Allow sends a code and the state back to the registered callback");
const code = cb.searchParams.get("code");

// 6 token exchange (+ negative cases)
const wrong = await fetch(asm.token_endpoint, form({ grant_type: "authorization_code", code, client_id: reg.client_id, redirect_uri: CALLBACK, code_verifier: "wrong-verifier-wrong-verifier-wrong-verifier" }));
const wrongErr = (await wrong.json()).error;
log("5 wrong PKCE verifier:", wrong.status, wrongErr);
check(wrong.status === 400 && wrongErr === "invalid_grant", "a wrong PKCE verifier is refused");
// The failed attempt consumed the code (single use), so authorize again for a fresh one.
await page.goto(authUrl); await page.click("button:has-text('Allow')"); await page.waitForTimeout(800);
const code2 = new URL(captured).searchParams.get("code");
const tok = await (await fetch(asm.token_endpoint, form({ grant_type: "authorization_code", code: code2, client_id: reg.client_id, redirect_uri: CALLBACK, code_verifier: verifier }))).json();
const reuse = await fetch(asm.token_endpoint, form({ grant_type: "authorization_code", code: code2, client_id: reg.client_id, redirect_uri: CALLBACK, code_verifier: verifier }));
log("6 tokens:", tok.token_type, tok.expires_in, "| refresh:", !!tok.refresh_token, "| code reuse:", reuse.status);
check(/^bearer$/i.test(tok.token_type ?? "") && tok.access_token && tok.refresh_token && tok.expires_in > 0, "the right verifier gets an access and a refresh token");
check(reuse.status === 400, "a code works only once");

// 7 MCP with the access token
const client = new Client({ name: "claude-sim", version: "1" });
await client.connect(new StreamableHTTPClientTransport(new URL(prm.resource), { requestInit: { headers: { Authorization: `Bearer ${tok.access_token}` } } }));
const list = await client.callTool({ name: "list_courses", arguments: {} });
log("7 MCP with OAuth token:", list.isError ? "ERROR" : "ok", list.isError ? list.content[0]?.text : JSON.parse(list.content[0].text).length, "courses");
check(!list.isError, "MCP works with the OAuth access token");
await client.close();

// 8 refresh rotation
const r1 = await (await fetch(asm.token_endpoint, form({ grant_type: "refresh_token", refresh_token: tok.refresh_token, client_id: reg.client_id }))).json();
const r2 = await fetch(asm.token_endpoint, form({ grant_type: "refresh_token", refresh_token: tok.refresh_token, client_id: reg.client_id }));
log("8 refresh:", !!r1.access_token, "| old refresh token rejected:", r2.status);
check(!!r1.access_token && r2.status === 400, "refreshing rotates the refresh token (the old one is refused)");

// 9 deny path and bad redirect
await page.goto(authUrl); await page.click("button:has-text('Deny')"); await page.waitForTimeout(600);
log("9 deny:", new URL(captured).searchParams.get("error"));
check(new URL(captured).searchParams.get("error") === "access_denied", "Deny sends access_denied to the callback");
await page.goto(authUrl.replace(encodeURIComponent(CALLBACK), encodeURIComponent("https://evil.example/cb")));
const h1 = await page.locator("h1").textContent();
log("10 unregistered redirect:", h1);
check(new URL(page.url()).origin === new URL(base).origin && !(await page.getByRole("button", { name: "Allow" }).count()), "an unregistered redirect URI gets an error page, not a consent screen");

// 11 open-redirect protection on login
await ctx.clearCookies(); await page.goto(`${base}/login?next=//evil.example`); await page.fill("#email", email); await page.fill("#password", password); await page.click("button:has-text('Sign in')"); await page.waitForTimeout(800);
log("11 login next=//evil →", page.url());
check(new URL(page.url()).origin === new URL(base).origin, "sign-in with next=//evil.example stays on Carmia");

// 12 revoke in the UI → token stops working
await page.goto(`${base}/settings/connections`);
await page.click(`button[aria-label="Revoke ${APP}"]`).then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click()); await page.waitForTimeout(500);
const after = await fetch(prm.resource, { method: "POST", headers: { authorization: `Bearer ${r1.access_token}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
log("12 after revoke:", after.status);
check(after.status === 401, "revoking the connection in Settings stops its tokens");
await b.close();
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
