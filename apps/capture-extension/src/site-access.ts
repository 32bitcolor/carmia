/**
 * The "Grant site access" page: Carmia Capture asks Chrome for a site only when a capture session needs it. Chrome
 * shows its own confirmation; once granted, the service worker closes this page and returns to the captured tab.
 */
const q = new URLSearchParams(location.search);
const origins = q.getAll("origin").filter((o) => /^https?:\/\/[^/]+$/.test(o));
const reason = q.get("reason") ?? "start";
const preferAll = q.get("all") === "1";
const $ = (id: string) => document.getElementById(id)!;
const hosts = origins.map((o) => new URL(o).host);
const list = hosts.length > 2 ? `${hosts.slice(0, 2).join(", ")} and ${hosts.length - 2} more` : hosts.join(" and ");

const why = $("why");
if (reason === "screenshots") {
  $("title").textContent = "Allow screenshots";
  why.textContent = "Chrome only lets an extension take pictures of a tab when it has access to all sites (or right after you select its toolbar button).";
  $("site").hidden = true;
} else {
  why.append(reason === "files" ? "To copy the pictures and fonts this page loads from " : "To capture ", Object.assign(document.createElement("span"), { className: "host", textContent: list || "this site" }), reason === "files" ? ", Carmia Capture needs access to that site." : ", Carmia Capture needs access to it. Chrome asks you to confirm.");
  if (hosts.length > 1) $("site").textContent = "Allow on these sites";
  if (!origins.length) $("site").hidden = true;
}
if (preferAll && reason !== "screenshots") {
  why.append(" Screenshot modes also need access to all sites.");
  $("all").classList.remove("secondary");
  $("site").classList.add("secondary");
}

async function ask(all: boolean) {
  const status = $("status");
  status.className = "";
  status.textContent = "";
  const granted = await chrome.permissions.request({ origins: all ? ["<all_urls>"] : origins.map((o) => `${o}/*`) }).catch(() => false);
  if (granted) {
    status.className = "ok";
    status.textContent = "Access granted. Returning to your tab…";
  } else {
    status.className = "err";
    status.textContent = "Access wasn't granted. Carmia Capture can't capture this site until it is.";
  }
}
$("site").addEventListener("click", () => void ask(false));
$("all").addEventListener("click", () => void ask(true));
