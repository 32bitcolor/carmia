import { createHmac, randomBytes } from "node:crypto";

/**
 * A stand-in admin portal for end-to-end tests of server recapture, served only when E2E_FIXTURES=1 (test servers).
 * Sign-in like a real SaaS console, on separate pages: email, then password, then a six-box code. Not a real app:
 * fixed test values (tests/server-recapture.e2e.mjs). GET /e2e/portal/__signout-all signs every session out, to
 * test Reconnect; GET /e2e/portal/__version?set=2 changes the app's wording, to test that a recapture sees changes.
 */
const EMAIL = "fixture@carmia.test";
const PASSWORD = "fixture-password";
const CODE = "246810";
/** Its authenticator secret (a public test value): codes made from it are accepted too, for saved sign-in tests. */
const FIXTURE_TOTP_SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
function totpAt(secret: string, step: number): string {
  let bits = "";
  for (const ch of secret) bits += "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", key).update(msg).digest();
  const o = h[h.length - 1]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
const codeOk = (code: unknown) => {
  if (code === CODE) return true;
  const step = Math.floor(Date.now() / 30_000);
  return [step - 1, step, step + 1].some((n) => totpAt(FIXTURE_TOTP_SECRET, n) === code);
};
const g = globalThis as { __cfFixtureSessions?: Map<string, "password" | "code" | "in">; __cfFixtureVersion?: number; __cfFixtureDeleted?: number };
const sessions = (g.__cfFixtureSessions ??= new Map());
const BASE = "/e2e/portal";

const page = (title: string, body: string, script = "") =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title} · Fixture Console</title><style>body{margin:0;font:15px system-ui,sans-serif;color:#1d2433;background:#f4f6fa}header{background:#0a2540;color:#fff;padding:14px 24px;font-weight:700}nav{position:fixed;top:48px;bottom:0;width:200px;background:#fff;border-right:1px solid #e3e7ef;padding:12px}nav a{display:block;padding:9px 12px;color:#1d2433;text-decoration:none}main{margin-left:225px;padding:24px}.card{background:#fff;border:1px solid #e3e7ef;border-radius:12px;padding:28px;width:340px;margin:80px auto}input{display:block;width:100%;box-sizing:border-box;padding:10px;margin:8px 0 14px;border:1px solid #c9d1e0;border-radius:8px}#digits input{width:36px;display:inline-block;margin:4px}button{background:#1462ff;color:#fff;border:0;padding:9px 16px;border-radius:8px;font-weight:600}</style></head><body>${body}${script}</body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
// A list whose rows open a menu, whose first item opens a dialog, and whose second really deletes.
const PEOPLE = `<table>${["Ada Lovelace", "Grace Hopper"].map((n) => `<tr><td>${n}</td><td><button type="button" aria-haspopup="menu" data-who="${n}">Actions</button></td></tr>`).join("")}</table><div id="layer"></div>`;
const PEOPLE_SCRIPT = `<script>const L=document.getElementById("layer");document.querySelectorAll("[data-who]").forEach(b=>b.onclick=()=>{L.innerHTML='<div role="menu" style="position:absolute;top:150px;left:520px;background:#fff;border:1px solid #999;padding:10px"><div role="menuitem" id="see">View details</div><div role="menuitem" id="del">Delete</div></div>';document.getElementById("see").onclick=()=>{L.innerHTML='<div role="dialog" aria-label="Details" style="position:absolute;top:150px;left:420px;background:#fff;border:1px solid #999;padding:24px"><h2>'+b.dataset.who+'</h2><p>Mathematician</p><button type="button">Save</button></div>'};document.getElementById("del").onclick=()=>{fetch("${BASE}/people",{method:"DELETE"});L.innerHTML="<p>Deleted.</p>"}})</script>`;
const sid = (req: Request) => /(?:^|;\s*)fx_sid=([a-f0-9]+)/.exec(req.headers.get("cookie") ?? "")?.[1];
const go = (to: string, cookie?: string) => new Response(null, { status: 303, headers: { location: to, ...(cookie && { "set-cookie": cookie }) } });

function enabled() {
  return process.env.E2E_FIXTURES === "1";
}

export async function GET(req: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  if (!enabled()) return new Response("Not found", { status: 404 });
  const path = (await params).path?.join("/") ?? "";
  const s = sid(req);
  const stage = s ? sessions.get(s) : undefined;
  if (path === "__version") {
    g.__cfFixtureVersion = Number(new URL(req.url).searchParams.get("set")) === 2 ? 2 : 1;
    return new Response(`version ${g.__cfFixtureVersion}`, { headers: { "content-type": "text/plain" } });
  }
  if (path === "__signout-all") {
    sessions.clear();
    return new Response("signed out", { headers: { "content-type": "text/plain" } });
  }
  // How many times anything asked this app to delete someone. Server recapture never should.
  if (path === "__deleted") return new Response(String(g.__cfFixtureDeleted ?? 0), { headers: { "content-type": "text/plain" } });
  if (path === "login") {
    if (stage === "in") return go(`${BASE}/app`);
    if (stage === "code")
      return page(
        "Verify",
        `<form class="card" method="post" action="${BASE}/login"><h2>Enter your code</h2><div id="digits">${[1, 2, 3, 4, 5, 6].map((i) => `<input maxlength="1" inputmode="numeric" aria-label="Digit ${i}">`).join("")}</div><input type="hidden" name="code"><button>Verify</button></form>`,
        `<script>const b=[...document.querySelectorAll('#digits input')];b[0].focus();b.forEach((i,n)=>i.addEventListener('input',()=>{if(i.value&&b[n+1])b[n+1].focus()}));document.querySelector('form').addEventListener('submit',()=>{document.querySelector('[name=code]').value=b.map(i=>i.value).join('')})</script>`,
      );
    if (stage === "password") return page("Password", `<form class="card" method="post" action="${BASE}/login"><h2>Password</h2><label>Password<input type="password" name="password" autofocus></label><button>Continue</button></form>`);
    return page("Sign in", `<form class="card" method="post" action="${BASE}/login"><h2>Sign in</h2><label>Email<input type="email" name="email" autofocus></label><button>Continue</button></form>`);
  }
  if (stage !== "in") return go(`${BASE}/login`);
  const view = path.replace(/^app\/?/, "") || "home";
  const title = { home: "Home", users: "Users", devices: "Devices" }[view] ?? "Not found";
  return page(title, `<header>Fixture Console</header><nav><a href="${BASE}/app">Home</a><a href="${BASE}/app/users">Users</a><a href="${BASE}/app/devices">Devices</a></nav><main><h1>${title}</h1><p id="note">${g.__cfFixtureVersion === 2 ? "Welcome back to the new console." : "Signed in to the console."}</p>${view === "users" ? PEOPLE : ""}</main>`, view === "users" ? PEOPLE_SCRIPT : "");
}

export async function POST(req: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  if (!enabled()) return new Response("Not found", { status: 404 });
  if ((await params).path?.join("/") !== "login") return new Response("Not found", { status: 404 });
  const f = new URLSearchParams(await req.text());
  let s = sid(req);
  let cookie: string | undefined;
  if (!s || !sessions.has(s)) {
    s = randomBytes(12).toString("hex");
    cookie = `fx_sid=${s}; Path=${BASE}; HttpOnly;${/^https/.test(req.headers.get("x-forwarded-proto") ?? req.url) ? " Secure;" : ""} SameSite=Lax`;
  }
  const stage = sessions.get(s);
  if (!stage && f.get("email") === EMAIL) sessions.set(s, "password");
  else if (stage === "password" && f.get("password") === PASSWORD) sessions.set(s, "code");
  else if (stage === "code" && codeOk(f.get("code"))) sessions.set(s, "in");
  else if (!stage) return go(`${BASE}/login`, cookie);
  return go(sessions.get(s) === "in" ? `${BASE}/app` : `${BASE}/login`, cookie);
}

export async function DELETE() {
  if (!enabled()) return new Response("Not found", { status: 404 });
  g.__cfFixtureDeleted = (g.__cfFixtureDeleted ?? 0) + 1;
  return new Response(null, { status: 204 });
}
