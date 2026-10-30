// OAuth 2.1 flow as an MCP host (e.g. Claude.ai) performs it. Usage: node tests/oauth.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const log = (...a) => console.log(...a);
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const form = (o) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o).toString() });

// 1–3 discovery
const unauth = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
const rm = unauth.headers.get("www-authenticate").match(/resource_metadata="([^"]+)"/)[1];
const prm = await (await fetch(rm)).json();
const asm = await (await fetch(`${prm.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json();
log("1 discovery:", unauth.status, "→", prm.resource, "| AS endpoints:", Object.keys(asm).filter((k) => k.endsWith("endpoint")).join(","), "| PKCE:", asm.code_challenge_methods_supported);

// 4 registration
const reg = await (await fetch(asm.registration_endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Claude", redirect_uris: [CALLBACK] }) })).json();
const badReg = await fetch(asm.registration_endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "x", redirect_uris: ["http://evil.example/cb"] }) });
log("2 registered:", reg.client_id, "| http non-localhost redirect rejected:", badReg.status);

// 5 authorize in a browser (sign in → consent → allow), capturing the redirect to the callback
const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const authUrl = `${asm.authorization_endpoint}?${new URLSearchParams({ response_type: "code", client_id: reg.client_id, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: "S256", state: "xyz", scope: "courses", resource: prm.resource })}`;
const b = await chromium.launch(); const ctx = await b.newContext(); const page = await ctx.newPage();
let captured = null;
await ctx.route("https://claude.ai/**", (route) => { captured = route.request().url(); route.fulfill({ status: 200, body: "ok" }); });
await page.goto(authUrl);
log("3 redirected to sign-in:", page.url().includes("/login?next="));
await page.fill("#email", "owner@courseforge.local"); await page.fill("#password", "dev-password-123"); await page.click("button:has-text('Sign in')");
await page.waitForSelector("text=Claude wants to access your CourseForge");
await page.screenshot({ path: (process.argv[2] ?? ".") + "/consent.png" });
await page.click("button:has-text('Allow')");
await page.waitForTimeout(800);
const cb = new URL(captured);
log("4 callback:", cb.origin + cb.pathname, "| state:", cb.searchParams.get("state"), "| has code:", !!cb.searchParams.get("code"));
const code = cb.searchParams.get("code");

// 6 token exchange (+ negative cases)
const wrong = await fetch(asm.token_endpoint, form({ grant_type: "authorization_code", code, client_id: reg.client_id, redirect_uri: CALLBACK, code_verifier: "wrong-verifier-wrong-verifier-wrong-verifier" }));
log("5 wrong PKCE verifier:", wrong.status, (await wrong.json()).error);
// The failed attempt consumed the code (single use), so authorize again for a fresh one.
await page.goto(authUrl); await page.click("button:has-text('Allow')"); await page.waitForTimeout(800);
const code2 = new URL(captured).searchParams.get("code");
const tok = await (await fetch(asm.token_endpoint, form({ grant_type: "authorization_code", code: code2, client_id: reg.client_id, redirect_uri: CALLBACK, code_verifier: verifier }))).json();
const reuse = await fetch(asm.token_endpoint, form({ grant_type: "authorization_code", code: code2, client_id: reg.client_id, redirect_uri: CALLBACK, code_verifier: verifier }));
log("6 tokens:", tok.token_type, tok.expires_in, "| refresh:", !!tok.refresh_token, "| code reuse:", reuse.status);

// 7 MCP with the access token
const client = new Client({ name: "claude-sim", version: "1" });
await client.connect(new StreamableHTTPClientTransport(new URL(prm.resource), { requestInit: { headers: { Authorization: `Bearer ${tok.access_token}` } } }));
const list = await client.callTool({ name: "list_courses", arguments: {} });
log("7 MCP with OAuth token:", list.isError ? "ERROR" : "ok", JSON.parse(list.content[0].text).length, "courses");
await client.close();

// 8 refresh rotation
const r1 = await (await fetch(asm.token_endpoint, form({ grant_type: "refresh_token", refresh_token: tok.refresh_token, client_id: reg.client_id }))).json();
const r2 = await fetch(asm.token_endpoint, form({ grant_type: "refresh_token", refresh_token: tok.refresh_token, client_id: reg.client_id }));
log("8 refresh:", !!r1.access_token, "| old refresh token rejected:", r2.status);

// 9 deny path and bad redirect
await page.goto(authUrl); await page.click("button:has-text('Deny')"); await page.waitForTimeout(600);
log("9 deny:", new URL(captured).searchParams.get("error"));
await page.goto(authUrl.replace(encodeURIComponent(CALLBACK), encodeURIComponent("https://evil.example/cb")));
log("10 unregistered redirect:", await page.locator("h1").textContent());

// 11 open-redirect protection on login
await ctx.clearCookies(); await page.goto(`${base}/login?next=//evil.example`); await page.fill("#email", "owner@courseforge.local"); await page.fill("#password", "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForTimeout(800);
log("11 login next=//evil →", page.url());

// 12 revoke in the UI → token stops working
await page.goto(`${base}/settings/connections`);
await page.click(`button[aria-label="Revoke Claude"]`); await page.waitForTimeout(500);
const after = await fetch(prm.resource, { method: "POST", headers: { authorization: `Bearer ${r1.access_token}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
log("12 after revoke:", after.status);
await b.close();
