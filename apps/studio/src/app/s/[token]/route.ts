import { clientIp } from "@/lib/audit";
import { shareHtml, sharePage, signGuestbook, unlockShareLink } from "@/lib/share-links";
import { linkRoute } from "@/lib/org-links";
import { SECURE } from "@/lib/public-url";
import { errorText } from "@/lib/error-text";
import { escapeAttr } from "@/lib/escape";
import { pageNonce, pagePolicy } from "@/lib/page-policy";

/*
 * A share link: /s/<token>. Public: the token is the credential, plus the link's password
 * when it has one (a cookie for that link, checked on the course data too). With a guestbook, the
 * learner says who they are first; a cookie for this link remembers it so their progress carries over.
 */

const HEADERS = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer" };
/** Only the script this page was sent with runs, and what it loads (the player). */
const headers = (nonce = pageNonce()) => ({ ...HEADERS, "content-security-policy": pagePolicy(nonce) });
const cookieName = (packageId: string) => `cf_share_${packageId.slice(-10)}`;

function page(title: string, body: string, status = 200) {
  return new Response(
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex" />
    <title>${escapeAttr(title)}</title>
    <style>
      :root { color-scheme: light dark; --ink: #1c1d22; --muted: #5c5f6a; --line: #d6d8de; --accent: #1f4fd8; --bg: #f6f7f9; --card: #fff; }
      @media (prefers-color-scheme: dark) { :root { --ink: #eceef2; --muted: #a9adb8; --line: #3a3d45; --accent: #7fa2ff; --bg: #16181d; --card: #1f2228; } }
      * { box-sizing: border-box; }
      body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 1.5rem; font: 1rem/1.5 system-ui, sans-serif; color: var(--ink); background: var(--bg); }
      main { width: 100%; max-width: 26rem; background: var(--card); border: 1px solid var(--line); border-radius: 0.875rem; padding: 1.75rem; }
      h1 { font-size: 1.375rem; line-height: 1.25; margin: 0 0 0.375rem; }
      p { margin: 0 0 1rem; color: var(--muted); }
      label { display: block; font-weight: 600; font-size: 0.875rem; margin: 1rem 0 0.375rem; }
      input { width: 100%; font: inherit; padding: 0.55rem 0.7rem; border: 1px solid var(--line); border-radius: 0.5rem; background: transparent; color: inherit; }
      input:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      button { margin-top: 1.25rem; width: 100%; font: inherit; font-weight: 600; padding: 0.6rem 1rem; border: 0; border-radius: 0.5rem; background: var(--accent); color: #fff; cursor: pointer; }
      @media (prefers-color-scheme: dark) { button { color: #0b1020; } }
      .error { color: #b42318; background: color-mix(in srgb, #b42318 10%, transparent); padding: 0.5rem 0.75rem; border-radius: 0.5rem; }
      @media (prefers-color-scheme: dark) { .error { color: #ffb4ab; } }
      .small { font-size: 0.8125rem; margin: 1rem 0 0; }
    </style>
  </head>
  <body><main>${body}</main></body>
</html>
`,
    { status, headers: headers() },
  );
}

function guestbookForm(title: string, book: "name" | "email", error?: string, values: { name?: string; email?: string } = {}) {
  return page(
    title,
    `<h1>${escapeAttr(title)}</h1>
    <p>Before you start, tell us who you are. Your ${book === "email" ? "name, email" : "name"} and progress are shared with the people who sent you this link.</p>
    ${error ? `<p class="error" role="alert">${escapeAttr(error)}</p>` : ""}
    <form method="post">
      <label for="name">Your name</label>
      <input id="name" name="name" autocomplete="name" required maxlength="80" value="${escapeAttr(values.name ?? "")}" ${error ? "" : "autofocus"} />
      ${book === "email" ? `<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required maxlength="200" value="${escapeAttr(values.email ?? "")}" />` : ""}
      <button type="submit">Start the course</button>
    </form>
    <p class="small">They're deleted when the link is deleted.</p>`,
    error ? 400 : 200,
  );
}

function passwordForm(title: string, error?: string) {
  return page(
    title,
    `<h1>${escapeAttr(title)}</h1>
    <p>This course is protected. Enter the password you were given.</p>
    ${error ? `<p class="error" role="alert" id="pw-error">${escapeAttr(error)}</p>` : ""}
    <form method="post">
      <input type="hidden" name="step" value="password" />
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required maxlength="200" ${error ? 'aria-describedby="pw-error"' : "autofocus"} />
      <button type="submit">Open the course</button>
    </form>`,
    error ? 401 : 200,
  );
}

function closed(title: string, state: "off" | "expired" | "missing") {
  const text = state === "expired" ? ["This link has expired", "Ask whoever shared it for a new one."] : state === "off" ? ["This course has been withdrawn", "Ask whoever shared it if there's a new link."] : ["This link doesn't exist", "Check the address, or ask whoever shared it."];
  return page(title || text[0]!, `<h1>${text[0]}</h1><p>${text[1]}</p>`, state === "missing" ? 404 : 410);
}

async function GET_handler(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const cookie = req.headers.get("cookie");
  const first = await sharePage(token, undefined, cookie);
  if (first.state === "missing") return closed("", "missing");
  if (first.state === "password") return passwordForm(first.title);
  if (first.state !== "guestbook" && first.state !== "open") return closed(first.title, first.state);
  const pkg = first.packageId;
  const guest = cookie?.match(new RegExp(`(?:^|;\\s*)${cookieName(pkg)}=([a-f0-9]{32})`))?.[1];
  const p = guest ? await sharePage(token, guest, cookie) : first;
  if (p.state === "guestbook") return guestbookForm(p.title, p.guestbook);
  if (p.state !== "open") return closed("", "missing");
  const nonce = pageNonce();
  return new Response(shareHtml(p.title, token, nonce, p.session), { headers: headers(nonce) });
}

async function POST_handler(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const form = await req.formData().catch(() => null);
  const cookie = req.headers.get("cookie");
  if (form?.get("step") === "password") {
    const first = await sharePage(token, undefined, cookie);
    if (first.state !== "password") return first.state === "missing" ? closed("", "missing") : first.state === "off" || first.state === "expired" ? closed(first.title, first.state) : Response.redirect(new URL(`/s/${token}`, req.url), 303);
    try {
      const c = await unlockShareLink(token, String(form.get("password") ?? ""), await clientIp());
      // Path=/: the course data and progress calls (/api/live/<token>/…) need it too.
      return new Response(null, { status: 303, headers: { location: `/s/${token}`, "set-cookie": `${c.name}=${c.value}; Path=/; Max-Age=${30 * 86_400}; HttpOnly; SameSite=Lax${SECURE ? "; Secure" : ""}`, "cache-control": "no-store" } });
    } catch (e) {
      return passwordForm(first.title, errorText(e, "Something went wrong. Try again."));
    }
  }
  const name = String(form?.get("name") ?? "");
  const email = String(form?.get("email") ?? "");
  const p = await sharePage(token, undefined, cookie);
  if (p.state === "password") return passwordForm(p.title);
  if (p.state !== "guestbook") return p.state === "open" ? Response.redirect(new URL(`/s/${token}`, req.url), 303) : closed(p.state === "missing" ? "" : p.title, p.state);
  try {
    const { session, packageId } = await signGuestbook(token, name, email, cookie);
    return new Response(null, {
      status: 303,
      headers: {
        location: `/s/${token}`,
        "set-cookie": `${cookieName(packageId)}=${session}; Path=/s/${token}; Max-Age=${365 * 86_400}; HttpOnly; SameSite=Lax${SECURE ? "; Secure" : ""}`,
        "cache-control": "no-store",
      },
    });
  } catch (e) {
    return guestbookForm(p.title, p.guestbook, errorText(e, "Something went wrong. Try again."), { name, email });
  }
}

// Runs in the organization the link belongs to (lib/org-links.ts).
export const GET = linkRoute("live", "token", GET_handler);
export const POST = linkRoute("live", "token", POST_handler);
