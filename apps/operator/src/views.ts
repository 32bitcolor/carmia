/** Server-rendered pages. Every value goes through `esc`; there is no client-side script. */
import type { Org, Owner } from "./api.ts";
import type { Session } from "./auth.ts";

export const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }) : "");
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

function layout(title: string, body: string, opts: { session?: Session | null; active?: "orgs" | "new" } = {}) {
  const s = opts.session?.authed ? opts.session : null;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)} · Carmia operator</title>
<link rel="stylesheet" href="/app.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <div class="top-in">
    <a class="brand" href="/"${s ? "" : ' tabindex="-1"'}><span class="mark" aria-hidden="true">C</span><span>Carmia <span class="muted">operator</span></span></a>
    ${
      s
        ? `<nav aria-label="Main" class="nav">
      <a href="/"${opts.active === "orgs" ? ' aria-current="page"' : ""}>Organizations</a>
      <a href="/orgs/new"${opts.active === "new" ? ' aria-current="page"' : ""}>New organization</a>
    </nav>
    <form method="post" action="/logout" class="logout">${csrf(s)}<button class="btn ghost" type="submit">Sign out</button></form>`
        : ""
    }
  </div>
</header>
<main id="main" class="page">
${s?.flash ? flash(s.flash) : ""}
${body}
</main>
</body>
</html>`;
}

const csrf = (s: Session) => `<input type="hidden" name="csrf" value="${esc(s.csrf)}">`;

function flash(f: NonNullable<Session["flash"]>) {
  return `<div class="flash ${f.kind}" role="${f.kind === "error" ? "alert" : "status"}">
  <p>${esc(f.text)}</p>
  ${
    f.link
      ? `<label class="label" for="flash-link">${esc(f.link.label)}</label>
  <input class="field mono" id="flash-link" readonly value="${esc(f.link.href)}">
  <p class="hint">Shown once. Send it to them yourself if the email doesn't arrive.</p>`
      : ""
  }
</div>`;
}

const errorBox = (error?: string) => (error ? `<div class="flash error" role="alert"><p>${esc(error)}</p></div>` : "");

function status(o: Org) {
  return o.status === "ACTIVE" ? `<span class="badge ok">Active</span>` : `<span class="badge warn">Suspended</span>`;
}

/* ------------------------------------------------------------------ sign in */

export function loginPage(s: Session, opts: { error?: string } = {}) {
  return layout(
    "Sign in",
    `<div class="auth card">
  <h1>Sign in</h1>
  <p class="muted">The operator console for this Carmia service.</p>
  ${errorBox(opts.error)}
  <form method="post" action="/login" class="stack">
    ${csrf(s)}
    <div>
      <label class="label" for="password">Operator password</label>
      <input class="field" id="password" name="password" type="password" autocomplete="current-password" required autofocus maxlength="1000">
    </div>
    <button class="btn primary wide" type="submit">Sign in</button>
  </form>
</div>`,
  );
}

/* ------------------------------------------------------------------ list */

export function orgsPage(s: Session, orgs: Org[], all: number, q: string) {
  const rows = orgs
    .map(
      (o) => `<tr>
    <th scope="row"><a href="/orgs/${esc(encodeURIComponent(o.id))}">${esc(o.name)}</a><span class="sub mono">${esc(o.slug)}</span></th>
    <td data-label="Status">${status(o)}</td>
    <td data-label="Owners">${o.owners.length ? o.owners.map((w) => `<span class="owner">${esc(w.email)}${w.setupPending ? ` <span class="badge">Setup pending</span>` : ""}</span>`).join("") : `<span class="muted">None</span>`}</td>
    <td data-label="Members" class="num">${o.members.toLocaleString("en-US")}</td>
    <td data-label="Courses" class="num">${o.courses.toLocaleString("en-US")}</td>
    <td data-label="Created">${esc(date(o.createdAt))}</td>
  </tr>`,
    )
    .join("");
  return layout(
    "Organizations",
    `<div class="head">
  <div><h1>Organizations</h1><p class="muted">${esc(plural(all, "organization"))} on this Carmia.</p></div>
  <a class="btn primary" href="/orgs/new">New organization</a>
</div>
<form method="get" action="/" role="search" class="search">
  <label class="label" for="q">Search</label>
  <div class="row">
    <input class="field" id="q" name="q" type="search" value="${esc(q)}" placeholder="Name, sign-in name or owner">
    <button class="btn" type="submit">Search</button>
    ${q ? `<a class="btn ghost" href="/">Clear</a>` : ""}
  </div>
</form>
${
  orgs.length
    ? `<div class="card table-wrap"><table class="orgs">
  <caption class="sr">${q ? `Organizations matching “${esc(q)}”` : "All organizations"}</caption>
  <thead><tr><th scope="col">Name</th><th scope="col">Status</th><th scope="col">Owners</th><th scope="col" class="num">Members</th><th scope="col" class="num">Courses</th><th scope="col">Created</th></tr></thead>
  <tbody>${rows}</tbody>
</table></div>`
    : `<div class="card empty"><p>${q ? `No organizations match “${esc(q)}”.` : "No organizations yet."}</p></div>`
}`,
    { session: s, active: "orgs" },
  );
}

/* ------------------------------------------------------------------ create */

export function newOrgPage(s: Session, opts: { error?: string; values?: Record<string, string> } = {}) {
  const v = opts.values ?? {};
  return layout(
    "New organization",
    `<div class="head"><div><p class="crumb"><a href="/">Organizations</a></p><h1>New organization</h1></div></div>
<div class="card pad narrow">
  ${errorBox(opts.error)}
  <form method="post" action="/orgs" class="stack">
    ${csrf(s)}
    <div>
      <label class="label" for="name">Organization name</label>
      <input class="field" id="name" name="name" required maxlength="80" autofocus value="${esc(v.name)}">
    </div>
    <div>
      <label class="label" for="slug">Sign-in name <span class="muted">(optional)</span></label>
      <input class="field mono" id="slug" name="slug" maxlength="30" pattern="[a-z][a-z0-9\\-]{1,28}[a-z0-9]" aria-describedby="slug-hint" value="${esc(v.slug)}">
      <p class="hint" id="slug-hint">3–30 lowercase letters, numbers and hyphens. Their single sign-on uses it. Leave it blank to make one from the name.</p>
    </div>
    <fieldset class="stack">
      <legend>First owner</legend>
      <div>
        <label class="label" for="ownerName">Name</label>
        <input class="field" id="ownerName" name="ownerName" maxlength="80" autocomplete="off" value="${esc(v.ownerName)}">
      </div>
      <div>
        <label class="label" for="ownerEmail">Email</label>
        <input class="field" id="ownerEmail" name="ownerEmail" type="email" required maxlength="200" autocomplete="off" aria-describedby="owner-hint" value="${esc(v.ownerEmail)}">
        <p class="hint" id="owner-hint">They get a link to choose their password, by email when Carmia can send it. Someone who already has a Carmia account just joins as the owner.</p>
      </div>
    </fieldset>
    <div class="row"><button class="btn primary" type="submit">Create organization</button><a class="btn ghost" href="/">Cancel</a></div>
  </form>
</div>`,
    { session: s, active: "new" },
  );
}

/* ------------------------------------------------------------------ detail */

function ownerItem(s: Session, o: Org, w: Owner) {
  return `<li class="owner-row">
  <div><strong>${esc(w.name)}</strong><span class="sub">${esc(w.email)}</span></div>
  <div class="row">
    ${w.disabled ? `<span class="badge warn">Suspended</span>` : ""}
    ${
      w.setupPending
        ? `<span class="badge">Setup pending</span>
    <form method="post" action="/orgs/${esc(encodeURIComponent(o.id))}/owners/${esc(encodeURIComponent(w.id))}/resend">${csrf(s)}<button class="btn small" type="submit" aria-label="Resend setup link to ${esc(w.email)}">Resend setup link</button></form>`
        : ""
    }
  </div>
</li>`;
}

export function orgPage(s: Session, o: Org, opts: { error?: string; values?: Record<string, string> } = {}) {
  const v = opts.values ?? {};
  const id = esc(encodeURIComponent(o.id));
  return layout(
    o.name,
    `<div class="head">
  <div><p class="crumb"><a href="/">Organizations</a></p><h1>${esc(o.name)} ${status(o)}</h1><p class="muted mono">${esc(o.slug)}</p></div>
</div>
${errorBox(opts.error)}
<div class="grid">
  <section class="card pad" aria-labelledby="facts-h">
    <h2 id="facts-h">Overview</h2>
    <dl class="facts">
      <div><dt>Members</dt><dd>${o.members.toLocaleString("en-US")}</dd></div>
      <div><dt>Courses</dt><dd>${o.courses.toLocaleString("en-US")}</dd></div>
      <div><dt>Created</dt><dd>${esc(date(o.createdAt))}</dd></div>
      ${o.status === "SUSPENDED" ? `<div><dt>Suspended</dt><dd>${esc(date(o.suspendedAt))}</dd></div>` : ""}
      ${o.status === "SUSPENDED" && o.suspendedReason ? `<div class="wide"><dt>Reason</dt><dd class="text">${esc(o.suspendedReason)}</dd></div>` : ""}
    </dl>
  </section>

  <section class="card pad" aria-labelledby="owners-h">
    <h2 id="owners-h">Owners</h2>
    ${o.owners.length ? `<ul class="owners">${o.owners.map((w) => ownerItem(s, o, w)).join("")}</ul>` : `<p class="muted">No owners.</p>`}
    <form method="post" action="/orgs/${id}/owners" class="stack top-gap">
      ${csrf(s)}
      <h3>Add an owner</h3>
      <div class="two">
        <div><label class="label" for="owner-name">Name</label><input class="field" id="owner-name" name="name" maxlength="80" autocomplete="off" value="${esc(v.name)}"></div>
        <div><label class="label" for="owner-email">Email</label><input class="field" id="owner-email" name="email" type="email" required maxlength="200" autocomplete="off" value="${esc(v.email)}"></div>
      </div>
      <div><button class="btn" type="submit">Add owner</button></div>
    </form>
  </section>

  <section class="card pad" aria-labelledby="status-h">
    <h2 id="status-h">${o.status === "ACTIVE" ? "Suspend" : "Reactivate"}</h2>
    ${
      o.status === "ACTIVE"
        ? `<p class="muted">Its members can't open it (people in other organizations land in one of those; the rest are signed out). Its AI connections, review, share and live links, LMS launches, SCIM and scheduled work stop. Nothing is deleted.</p>
    <form method="post" action="/orgs/${id}/suspend" class="stack">
      ${csrf(s)}
      <div><label class="label" for="reason">Reason <span class="muted">(optional, kept with the organization)</span></label><textarea class="field area" id="reason" name="reason" maxlength="500" rows="3">${esc(v.reason)}</textarea></div>
      <div><button class="btn danger" type="submit">Suspend organization</button></div>
    </form>`
        : `<p class="muted">Its members, links, connections and scheduled work all come back as they were.</p>
    <form method="post" action="/orgs/${id}/reactivate">${csrf(s)}<button class="btn primary" type="submit">Reactivate organization</button></form>`
    }
  </section>
</div>`,
    { session: s, active: "orgs" },
  );
}

export function messagePage(s: Session | null, title: string, text: string) {
  return layout(title, `<div class="card pad narrow"><h1>${esc(title)}</h1><p class="muted">${esc(text)}</p><p><a class="btn" href="/">Back to organizations</a></p></div>`, { session: s ?? null });
}
