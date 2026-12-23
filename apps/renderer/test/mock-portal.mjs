// A stand-in "admin portal" for testing screen capture end to end, like a real SaaS console:
// two-step sign-in (email, then password, then an authenticator code), a session cookie, and a
// single-page app that loads its data from an API after sign-in (with a live clock to test
// ignore regions). Usage: node test/mock-portal.mjs [port]  (default 4600)
//   Sign in as admin@example.test / demo-password, TOTP secret JBSWY3DPEHPK3PXP.
//   GET /__version?set=2 switches the UI version (a different button label), to test refreshes.
//   /console is a hash-routed app (#/users, #/users/<id>, #/groups, …) for page discovery, with a
//   sign-out link and a "danger" link the crawler must not follow (GET /__visits lists what was opened).
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { totp } from "../sign-in.mjs";

const PORT = Number(process.argv[2] ?? 4600);
const SECRET = "JBSWY3DPEHPK3PXP";
const sessions = new Map(); // id → { stage: "password" | "otp" | "in" }
let version = 1;
const visits = [];
// Pages reachable only through a JumpCloud-style pop-up menu (no links: items navigate by script).
const MENU_PAGES = { "policies": "Policy Management", "patches": "Patch Management", "software": "Software Management" };
const CONSOLE_PAGES = {
  "": "Home",
  "users": "Users",
  "devices": "Devices",
  "groups": "User Groups",
  "settings": "Settings",
  "settings/security": "Security settings",
};

const page = (body, script = "") => `<!doctype html><html><head><meta charset="utf-8"><title>Demo Admin Portal</title>
<style>body{margin:0;font:15px system-ui,sans-serif;color:#1d2433;background:#f4f6fa}header{background:#0a2540;color:#fff;padding:14px 24px;font-weight:700}
nav{position:fixed;top:48px;bottom:0;width:200px;background:#fff;border-right:1px solid #e3e7ef;padding:12px}nav a{display:block;padding:9px 12px;border-radius:8px;color:#1d2433;text-decoration:none}nav a.on{background:#e8f0ff;font-weight:600}
main{margin-left:225px;padding:24px}table{border-collapse:collapse;background:#fff;width:100%;border:1px solid #e3e7ef}td,th{padding:10px 14px;border-bottom:1px solid #eef1f6;text-align:left}
.btn{background:#1462ff;color:#fff;border:0;padding:9px 16px;border-radius:8px;font-weight:600}.card{background:#fff;border:1px solid #e3e7ef;border-radius:12px;padding:28px;width:340px;margin:80px auto}
input{display:block;width:100%;box-sizing:border-box;padding:10px;margin:8px 0 14px;border:1px solid #c9d1e0;border-radius:8px}</style></head><body>${body}${script}</body></html>`;

function cookie(req) {
  return /(?:^|;\s*)demo_sid=([a-f0-9]+)/.exec(req.headers.cookie ?? "")?.[1];
}

createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const sid = cookie(req);
  const s = sid ? sessions.get(sid) : undefined;
  const send = (status, body, type = "text/html", headers = {}) => (res.writeHead(status, { "content-type": type, ...headers }), res.end(body));
  const read = () => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(new URLSearchParams(b))); });

  if (url.pathname === "/__version") {
    version = Number(url.searchParams.get("set") ?? 1);
    return send(200, `version ${version}`, "text/plain");
  }
  if (url.pathname === "/__visits") return send(200, JSON.stringify(visits), "application/json");
  // Files for server recapture tests (/console?files=1): an image, a background picture in a stylesheet the page
  // loads from another origin (127.0.0.1, so its rules can't be read in the page), and a blob: picture.
  if (url.pathname === "/__files/logo.svg") return send(200, `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="32"><rect width="120" height="32" rx="6" fill="#1462ff"/><text x="12" y="22" fill="#fff" font-family="sans-serif" font-size="16">Demo</text></svg>`, "image/svg+xml", { "access-control-allow-origin": "*" });
  if (url.pathname === "/__files/bg.png") return send(200, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGNg+M/wn4GBgYEBAA8AAf8Ww8l0AAAAAElFTkSuQmCC", "base64"), "image/png", { "access-control-allow-origin": "*" });
  if (url.pathname === "/__files/app.css") return send(200, `.hero{height:60px;background:url(bg.png) repeat;border-radius:8px}.hero-note{color:#0a7a3f;font-weight:700}`, "text/css");
  if (url.pathname === "/logout") {
    visits.push("logout");
    if (sid) sessions.delete(sid);
    return send(303, "", "text/plain", { location: "/login" });
  }
  if (url.pathname === "/console") {
    if (s?.stage !== "in") return send(303, "", "text/plain", { location: "/login/strict" });
    // Hash routes, rendered by script; detail pages use ids like a real console.
    const ids = ["5f1a2b3c4d5e6f7a8b9c0d1e", "5f1a2b3c4d5e6f7a8b9c0d2f", "5f1a2b3c4d5e6f7a8b9c0d3a"];
    // ?clutter=1: the temporary messaging screenshots shouldn't show (trial banner, product guide,
    // welcome dialog, toasts, cookie notice), plus an "Add user" dialog that is real content.
    const clutter = url.searchParams.get("clutter")
      ? `<div id="trial" style="background:#ffb020;padding:10px 24px;font-weight:600">You have 12 days left in your free trial. <a href="#/billing">Upgrade now</a></div>
<div id="pendo-base"><div class="_pendo-guide" style="position:fixed;right:24px;top:120px;width:300px;background:#fff;border:2px solid #7b2;padding:16px;z-index:50">New! Try our reports. <button>Next</button></div></div>
<div role="dialog" aria-modal="true" id="welcome" style="position:fixed;left:50%;top:30%;transform:translateX(-50%);background:#fff;padding:24px;border:1px solid #ccc;z-index:60"><h2>Welcome to your trial workspace</h2><button aria-label="Close" onclick="this.parentElement.remove();document.getElementById('dim').remove()">×</button></div>
<div id="dim" style="position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:55"></div>
<div class="toast" role="status" style="position:fixed;bottom:20px;right:20px;width:280px;background:#222;color:#fff;padding:12px;z-index:70">Saved your preferences</div>
<div id="onetrust-banner-sdk" style="position:fixed;bottom:0;left:0;right:0;background:#eee;padding:16px">We use cookies. <button>Accept</button></div>
<div class="jc-stack" style="position:fixed;right:24px;top:60px;width:380px;z-index:65">${["Conditional Access Policies", "Password Manager"].map((f) => `<div class="jc-card" style="background:#fff;border:1px solid #ddd;padding:16px;margin-bottom:8px"><span>TRIAL</span><p>Thank you for trying <b>${f}</b>. You are <b>175 days past</b> the <a href="#/x">fair use</a> period. <a href="#/u">Upgrade</a> your plan to add this feature, or <a href="#/s">stop the trial</a>.</p><button>Upgrade</button> <button>Got It</button></div>`).join("")}</div>
<div id="title-row" style="position:absolute;left:250px;top:60px;display:flex;gap:12px;align-items:center"><h1 style="margin:0">Asset Management</h1><span class="badge">TRIAL 88 days past. <a href="#/learn">Learn More</a> .</span></div>
<div class="info-bar" style="margin:120px 24px 0 250px;background:#dbeafe;padding:14px;display:flex;justify-content:space-between"><span>✨<b>Enhancement:</b> Generate scripts using AI from the New Command page. <a href="#/x">Learn more</a></span><span><button>Enable</button> <button aria-label="Close"><svg width="12" height="12"></svg></button></span></div>
<iframe id="mfe" title="Reports" style="position:absolute;left:600px;top:200px;width:500px;height:120px;border:1px solid #ccc" srcdoc="<h2 style='font:16px sans-serif'>Reports <span style='background:#cff;padding:2px 6px'>TRIAL <b>12</b>days past.<a href='#'>Learn More</a></span></h2>"></iframe>
<page-title style="position:absolute;left:250px;top:430px"></page-title><script>customElements.define('page-title',class extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:'open'});r.innerHTML='<h2 style="margin:0">Reports <span class="pill">TRIAL <b>5</b>days past. <a href="#">Learn More</a></span></h2>'}})</script>
<div class="help-launcher" style="position:fixed;left:240px;bottom:20px;background:#fff;border:1px solid #ccc;padding:10px 14px;border-radius:20px">Need help? Chat with us</div>
<div class="status-strip" style="background:#fde;padding:8px 24px">1 macOS devices are not enrolled in MDM - <a href="#/devices">View Devices</a></div>
<script>setTimeout(()=>{const t=document.createElement('div');t.className='snackbar';t.style='position:fixed;top:70px;right:20px;width:260px;background:#06c;color:#fff;padding:10px;z-index:70';t.textContent='Your free trial ends soon';document.body.appendChild(t)},900)</script>`
      : "";
    const files = url.searchParams.get("files")
      ? `<link rel="stylesheet" href="http://127.0.0.1:${PORT}/__files/app.css"><img id="logo" src="/__files/logo.svg" alt="Demo logo" style="position:absolute;right:140px;top:8px"><div class="hero" style="margin:60px 24px 0 250px"></div><p class="hero-note" style="margin-left:250px">Styled by a stylesheet from another origin</p><div id="blobimg" style="margin-left:250px"></div><closed-card style="margin-left:250px"></closed-card>
<script>fetch('/__files/bg.png').then(r=>r.blob()).then(b=>{const u=URL.createObjectURL(b);const i=new Image();i.alt='From a blob';i.width=40;i.height=40;i.onload=()=>URL.revokeObjectURL(u);i.src=u;document.getElementById('blobimg').append(i)});
customElements.define('closed-card',class extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:'closed'});r.innerHTML='<p>Inside a closed shadow root</p>'}})</script>`
      : "";
    return send(200, page(`${clutter}${files}<header>Demo Console</header><button id="add-user" onclick="document.getElementById('add-dlg').hidden=false" style="position:absolute;right:24px;top:8px">Add user</button><div role="dialog" id="add-dlg" hidden style="position:fixed;left:40%;top:40%;background:#fff;border:1px solid #888;padding:20px;z-index:40"><h2>Add a user</h2><button aria-label="Close">×</button></div><form id="org" style="position:absolute;right:24px;top:60px"><label>Contact Email <input type="email" name="contactEmail" value="hubert@planetexpress.test" oninput="fetch('/api/visit?r=dirty')"></label><label>Client secret <input type="password" name="clientSecret" oninput="fetch('/api/visit?r=secret-dirty')"></label><button type="submit" onclick="fetch('/api/visit?r=saved');return false">Save</button></form><nav>${Object.entries(CONSOLE_PAGES).map(([r, t]) => `<a href="#/${r}">${t}</a>`).join("")}<div class="nav-group"><button type="button" id="dm" aria-haspopup="menu" onclick="const m=document.getElementById('dm-menu');m.hidden=!m.hidden">Device Management</button><ul role="menu" id="dm-menu" hidden style="position:fixed;left:200px;top:200px;background:#fff;border:1px solid #ccc;list-style:none;padding:6px;z-index:30">${Object.entries(MENU_PAGES).map(([r, t]) => `<li role="menuitem" tabindex="0" onclick="location.hash='#/${r}';this.parentElement.hidden=true">${t}</li>`).join("")}<li role="menuitem" tabindex="0" onclick="fetch('/api/visit?r=reset-all')">Reset all devices</li></ul></div><a href="/logout">Sign out</a><a href="https://example.org/docs">Help (external)</a></nav><main id="root"></main>`,
      `<script>const P=${JSON.stringify(CONSOLE_PAGES)},ids=${JSON.stringify(ids)};const go=()=>{const r=location.hash.replace(/^#[/]?/,'');fetch('/api/visit?r='+encodeURIComponent(r));const m=/^users[/]([0-9a-z]+)$/.exec(r);
const PM=${JSON.stringify(MENU_PAGES)};document.title=(m?'User':P[r]??PM[r]??'Not found')+' | Demo Console';
document.getElementById('root').innerHTML=m?'<h1>User '+m[1].slice(-4)+'</h1><a href="#/users">Back to users</a>':r==='users'?'<h1>Users</h1><ul>'+ids.map(i=>'<li><a href="#/users/'+i+'">User '+i.slice(-4)+'</a></li>').join('')+'</ul>':r==='settings'?'<h1>Settings</h1><a href="#/settings/security">Security</a> <a href="#/settings/delete-organization">Delete organization</a>':'<h1>'+(P[r]??PM[r]??'Not found')+'</h1>'};addEventListener('hashchange',go);go()</script>`));
  }
  // A stricter, single-page-app style sign-in (like many SaaS consoles): no <form>, so Enter does
  // nothing; Continue enables only after typing; the code goes in six one-digit boxes.
  if (url.pathname === "/login/strict" && req.method === "GET") {
    const stage = s?.stage ?? "email";
    // Back to the page that was asked for (browsers keep its #/route through redirects).
    if (stage === "in") return send(303, "", "text/plain", { location: "/console" });
    const field =
      stage === "otp"
        ? `<div id="digits">${[0, 1, 2, 3, 4, 5].map((i) => `<input maxlength="1" inputmode="numeric" aria-label="Digit ${i + 1}" style="width:36px;display:inline-block;margin:4px">`).join("")}</div>`
        : stage === "password"
          ? `<label>Password<input type="password" id="v"></label>`
          : `<label>Email<input type="email" name="email" id="v" placeholder="Administrator Email Address"></label>`;
    const name = stage === "otp" ? "otp" : stage === "password" ? "password" : "email";
    return send(200, page(`<div class="card"><h2>Admin sign in</h2>${field}<button class="btn" id="go" disabled>Continue</button></div>`,
      `<script>const go=document.getElementById('go');const val=()=>${stage === "otp" ? "[...document.querySelectorAll('#digits input')].map(i=>i.value).join('')" : "document.getElementById('v').value"};
document.addEventListener('input',e=>{if(e.target.maxLength===1&&e.target.value&&e.target.nextElementSibling)e.target.nextElementSibling.focus();go.disabled=val().length<${stage === "otp" ? 6 : 1}});
go.onclick=()=>fetch('/login',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'${name}='+encodeURIComponent(val()),redirect:'manual'}).then(()=>setTimeout(()=>location.reload(),300));</script>`));
  }
  // A sign-in page that takes a while to draw its form (blank first, no requests), and one that never does.
  if (url.pathname === "/login/slow" || url.pathname === "/login/blank")
    return send(200, page(`<div id="late"></div>`, url.pathname === "/login/slow" ? `<script>setTimeout(()=>{document.getElementById('late').innerHTML='<h2>Welcome back</h2><label>Email<input type="email" name="email"></label><button>Continue</button>'},3000)</script>` : ""));
  // An admin page about single sign-on: "/sso" in its address and a user filter, but it's the app, not a sign-in.
  if (url.pathname === "/console/sso")
    return send(200, page(`<nav><a href="/console">Home</a></nav><h1>SSO applications</h1><input name="user-filter" placeholder="Filter by user">`));
  if (url.pathname === "/login" && req.method === "GET") {
    const stage = s?.stage ?? "email";
    if (stage === "password") return send(200, page(`<form class="card" method="post" action="/login"><h2>Password</h2><label>Password<input type="password" name="password" autofocus></label><button class="btn">Continue</button></form>`));
    if (stage === "otp") return send(200, page(`<form class="card" method="post" action="/login"><h2>Verify</h2><label>Code<input name="otp" autocomplete="one-time-code" inputmode="numeric" autofocus></label><button class="btn">Verify</button></form>`));
    return send(200, page(`<form class="card" method="post" action="/login"><h2>Sign in</h2><label>Email<input type="email" name="email" autofocus></label><button class="btn">Continue</button></form>`));
  }
  if (url.pathname === "/login" && req.method === "POST") {
    return void read().then((f) => {
      let id = sid && sessions.has(sid) ? sid : randomBytes(12).toString("hex");
      const cur = sessions.get(id) ?? { stage: "email" };
      if (cur.stage === "email" && f.get("email") === "admin@example.test") cur.stage = "password";
      else if (cur.stage === "password" && f.get("password") === "demo-password") cur.stage = "otp";
      else if (cur.stage === "otp" && f.get("otp") === totp(SECRET)) cur.stage = "in";
      sessions.set(id, cur);
      send(303, "", "text/plain", { location: cur.stage === "in" ? "/app/devices" : "/login", "set-cookie": `demo_sid=${id}; Path=/; HttpOnly` });
    });
  }
  if (url.pathname.startsWith("/api/")) {
    if (s?.stage !== "in") return send(401, "{}", "application/json");
    if (url.pathname === "/api/visit") return (visits.push(url.searchParams.get("r") ?? ""), send(204, ""));
    return send(200, JSON.stringify({ devices: [{ name: "MBP-Leela", os: "macOS 15", user: "leela" }, { name: "WIN-Fry", os: "Windows 11", user: "fry" }], now: new Date().toISOString() }), "application/json");
  }
  if (url.pathname.startsWith("/app")) {
    if (s?.stage !== "in") return send(303, "", "text/plain", { location: "/login" });
    const label = version === 1 ? "+ Add device" : "+ New device";
    // Rendered by script after an API call, like a real single-page app.
    return send(200, page(`<header>Demo Admin Portal</header><nav><a class="on" href="/app/devices">Devices</a><a href="/app/users">Users</a></nav><main id="root">Loading…</main>`,
      `<script>fetch('/api/devices').then(r=>r.json()).then(d=>{document.getElementById('root').innerHTML='<div style="display:flex;justify-content:space-between;align-items:center"><h1>Devices</h1><button class="btn" id="add">${label}</button></div><p class="clock">Updated '+d.now+'</p><table id="devices"><tr><th>Name</th><th>OS</th><th>User</th></tr>'+d.devices.map(x=>'<tr><td>'+x.name+'</td><td>'+x.os+'</td><td class="who">'+x.user+'</td></tr>').join('')+'</table>'})</script>`));
  }
  return send(303, "", "text/plain", { location: "/app/devices" });
}).listen(PORT, () => console.log(`mock portal on :${PORT}`));
