// Server recapture of screens reached by clicking: the recorded clicks are found again on the page as it is now and
// repeated, only when they're safe, and nothing that changes the app ever leaves the browser.
// Usage: node test/paths.test.mjs (builds the bundles first; Playwright's Chromium installed).
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { changesSomething } from "../recapture.mjs";

const R = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
execFileSync(process.execPath, ["build.mjs", "--server"], { cwd: `${R}/../capture-extension`, stdio: "ignore" });
let failed = 0;
const check = (ok, what) => (console.log(ok ? "✓" : "✗", what), ok || failed++);

for (const [m, u, b, want, type] of [
  ["GET", "/users/delete", "", false], ["POST", "/api/search", '{"q":"ada"}', false], ["POST", "/graphql", '{"query":"query Users { users { id } }"}', false],
  ["POST", "/graphql", '{"query":"\\n  mutation Kill { kill }"}', true], ["POST", "/graphql", '[{"query":"query A {a}"},{"query":"mutation B {b}"}]', true],
  ["DELETE", "/users/1", "", true], ["PATCH", "/users/1", "", true], ["POST", "/users/1/suspend", "", true], ["POST", "/api/updateUser", "", true], ["POST", "/settings", "", false], ["POST", "/settings", "name=x", true, "application/x-www-form-urlencoded"],
].map((r) => /** @type {[string, string, string, boolean, string?]} */ (r))) check(changesSomething(m, `https://app.example.com${u}`, b, type) === want, `${m} ${u} ${b.slice(0, 40)} ${want ? "changes something" : "only reads"}`);

/* An app: a list whose rows have a menu; the menu opens a dialog; and buttons that do things. */
const writes = [];
const app = (v2) => `<!doctype html><html lang="en"><title>Users</title><style>body{font:16px sans-serif;padding:20px}.menu,.dlg{position:absolute;top:120px;left:300px;background:#fff;border:1px solid #999;padding:12px}</style>
<h1>${v2 ? "People" : "Users"}</h1>${v2 ? "<p>New banner</p>" : ""}<table>${(v2 ? ["Alan Turing", "Grace Hopper", "Ada Lovelace"] : ["Ada Lovelace", "Grace Hopper"]).map((n) => `<tr><td>${n}</td><td><button class="more" aria-haspopup="menu" data-who="${n}">Actions</button></td></tr>`).join("")}</table>
<button id="sync">Sync now</button> <button id="sneaky">View report</button> <a id="out" href="/logout">Ada's account</a>
<div id="layer"></div><script>
const layer = document.getElementById("layer");
document.querySelectorAll(".more").forEach(b => b.onclick = () => setTimeout(() => { layer.innerHTML = '<div class="menu" role="menu"><div role="menuitem" id="details">View details of ' + b.dataset.who + '</div><div role="menuitem" id="del">Delete</div></div>';
  document.getElementById("details").onclick = () => { layer.innerHTML = '<div class="dlg" role="dialog"><h2>' + b.dataset.who + '</h2><p>Department: Engineering</p><button>Save</button></div>'; };
  document.getElementById("del").onclick = () => fetch("/api/users/1", { method: "DELETE" }); }, 250));
document.getElementById("sync").onclick = () => fetch("/api/sync", { method: "POST" });
document.getElementById("sneaky").onclick = () => fetch("/graphql", { method: "POST", body: JSON.stringify({ query: "mutation { log }" }) });
</script>`;
let v2 = false;
const site = createServer((q, r) => {
  if (!["GET", "HEAD"].includes(q.method)) writes.push(`${q.method} ${q.url}`);
  if (q.url === "/logout") writes.push("logout");
  r.writeHead(200, { "content-type": "text/html" }).end(app(v2));
}).listen(33941);
const srv = spawn(process.execPath, [`${R}/server.mjs`], { env: { ...process.env, PORT: "33942", INTERNAL_SECRET: "test-secret", CAPTURE_ALLOW_PRIVATE: "1" }, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1500));
const call = async (body) => {
  const r = await fetch("http://127.0.0.1:33942/recapture", { method: "POST", headers: { "x-internal-secret": "test-secret", "content-type": "application/json" }, body: JSON.stringify({ url: "http://localhost:33941/users", allowedHosts: ["localhost"], session: null, viewport: { width: 1200, height: 800 }, ...body }) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.json();
};
const print = (o) => ({ tag: "button", attrs: {}, classes: [], own: "", text: "", context: [], path: [], order: 0.5, kids: "", ...o });
const more = (who) => print({ attrs: { "aria-haspopup": "menu" }, classes: ["more"], own: "Actions", text: "Actions", context: [...who.toLowerCase().split(" "), "actions"], path: ["td", "tr", "tbody", "table", "body"], order: 0.4 });
const item = (t) => print({ tag: "div", attrs: { role: "menuitem" }, own: t, text: t, path: ["div.menu", "div", "body", "html"], order: 0.9 });

try {
  const menu = await call({ clicks: [more("Ada Lovelace")] });
  check(menu.signedIn && /View details of Ada Lovelace/.test(menu.html), "an open menu is captured open");
  const dlg = await call({ clicks: [more("Ada Lovelace"), item("View details of Ada Lovelace")] });
  check(/Department: Engineering/.test(dlg.html) && /<h2[^>]*>Ada Lovelace/.test(dlg.html), "so is a dialog two clicks in");
  v2 = true;
  const moved = await call({ clicks: [more("Ada Lovelace"), item("View details of Ada Lovelace")] });
  check(/<h2[^>]*>Ada Lovelace/.test(moved.html) && /People/.test(moved.html), "the same person's, after the app changed and the rows moved");

  const del = await call({ clicks: [more("Ada Lovelace"), item("Delete")] });
  check(del.stopped?.step === 1 && /“Delete” looks like it changes something/.test(del.stopped.why) && del.stopped.picture?.length > 1000 && !del.html, `it stops before Delete, with a picture (${del.stopped?.why})`);
  const sync = await call({ clicks: [print({ attrs: { id: "sync" }, own: "Sync now", text: "Sync now", path: ["body", "html"] })] });
  check(sync.stopped && !writes.length, "and before Sync now");
  const sneaky = await call({ clicks: [print({ attrs: { id: "sneaky" }, own: "View report", text: "View report", path: ["body", "html"] })] });
  check(/tried to change something/.test(sneaky.stopped?.why ?? ""), "a button that says View but changes something is caught, and the request blocked");
  const out = await call({ clicks: [print({ tag: "a", attrs: { id: "out", href: "logout" }, own: "Ada's account", text: "Ada's account", path: ["body", "html"] })] });
  check(!!out.stopped, "a link that signs out isn't followed, whatever it's called");
  const gone = await call({ clicks: [print({ attrs: { "data-testid": "export" }, own: "Quarterly export", text: "Quarterly export" })] });
  check(/isn't on the page any more/.test(gone.stopped?.why ?? ""), "something that's gone is reported, not guessed");
  check(!writes.length, `through all of that, the app received nothing that changes it${writes.length ? `: ${writes}` : ""}`);

  // The recorded click was a Shift+click: it never went through, and the screen is the plain page.
  const plain = await call({ clicks: [more("Ada Lovelace")], expect: ["people", "new", "banner", "alan", "turing", "grace", "hopper", "ada", "lovelace", "actions", "sync", "now", "view", "report", "account"] });
  check(plain.html && !/View details of/.test(plain.html), "a click that never went through isn't repeated: the page fits the old screen better");
} catch (e) {
  check(false, String(e?.message ?? e).slice(0, 400));
} finally {
  srv.kill();
  site.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nserver recapture paths passed");
process.exit(failed ? 1 : 0);
