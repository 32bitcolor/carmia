/** The operator app's request handler (src/server.ts starts it). */
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { searchOrgs, StudioClient, StudioError, type OwnerResult } from "./api.ts";
import { LoginLimiter, parseCookies, sameOrigin, sessionCookie, Sessions, tokenMatches, verifyPassword, type Session } from "./auth.ts";
import { loginPage, messagePage, newOrgPage, orgPage, orgsPage } from "./views.ts";

export interface Config {
  passwordHash: string;
  secureCookie: boolean;
  client: StudioClient;
  sessions?: Sessions;
  limiter?: LoginLimiter;
}

const CSS = readFileSync(new URL("../public/app.css", import.meta.url));

const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy": "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "x-content-type-options": "nosniff",
  // same-origin, not no-referrer: with no-referrer, browsers send `Origin: null` on form posts, which sameOrigin() refuses.
  "referrer-policy": "same-origin",
  "x-frame-options": "DENY",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};

const MAX_BODY = 16 * 1024;

function readForm(req: IncomingMessage): Promise<URLSearchParams> {
  return new Promise((resolve, reject) => {
    if (!/^application\/x-www-form-urlencoded\b/i.test(req.headers["content-type"] ?? "")) return reject(new Error("form"));
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(new URLSearchParams(Buffer.concat(chunks).toString("utf8"))));
    req.on("error", reject);
  });
}

const one = (f: URLSearchParams, k: string, max = 500) => (f.get(k) ?? "").slice(0, max).trim();

function ownerFlash(r: OwnerResult, what: string): NonNullable<Session["flash"]> {
  const who = r.owner.email;
  if (!r.setupLink) return { kind: "ok", text: `${what} ${who} already had a Carmia account: they sign in with it and find ${r.org.name} in the menu under their name.${r.emailed ? " They've been emailed." : ""}` };
  return {
    kind: "ok",
    text: `${what} ${r.emailed ? `${who} has been emailed a link to choose their password.` : `Email isn't set up on Carmia, so send ${who} this link to choose their password.`} It works once, for a week.`,
    link: { label: `Setup link for ${who}`, href: r.setupLink },
  };
}

export function createApp(cfg: Config) {
  const sessions = cfg.sessions ?? new Sessions();
  const limiter = cfg.limiter ?? new LoginLimiter();
  const cookie = sessionCookie(cfg.secureCookie);
  const client = cfg.client;

  return async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? "/", "http://operator.local");
    const path = url.pathname;
    const method = req.method ?? "GET";
    const ip = req.socket.remoteAddress ?? "?";
    const send = (status: number, body: string | Buffer, type = "text/html; charset=utf-8", extra: Record<string, string | string[]> = {}) => {
      res.writeHead(status, { ...SECURITY_HEADERS, "content-type": type, "cache-control": "no-store", ...extra });
      res.end(body);
    };
    const redirect = (to: string, extra: Record<string, string | string[]> = {}) => send(303, "", "text/plain", { location: to, ...extra });

    try {
      if (method === "GET" && path === "/app.css") return send(200, CSS, "text/css; charset=utf-8", { "cache-control": "public, max-age=300" });
      if (method === "GET" && path === "/healthz") return send(200, "ok", "text/plain");

      const session = sessions.get(parseCookies(req.headers.cookie)[cookie.name]);
      const isPost = method === "POST";
      let form = new URLSearchParams();
      if (isPost) {
        // Every form post: same origin, and the session's CSRF token.
        if (!sameOrigin(req.headers.origin, req.headers.host)) return send(403, messagePage(session, "Not allowed", "That request came from another site."));
        try {
          form = await readForm(req);
        } catch {
          return send(400, messagePage(session, "Bad request", "That form couldn't be read."));
        }
        if (!session || !tokenMatches(form.get("csrf"), session.csrf)) {
          if (path === "/login") return redirect("/login");
          return send(403, messagePage(null, "Your session ended", "Sign in again, then try once more."));
        }
      } else if (method !== "GET" && method !== "HEAD") return send(405, "", "text/plain", { allow: "GET, POST" });

      /* ---------------------------------------------------------- sign in / out */
      if (path === "/login") {
        if (session?.authed) return redirect("/");
        if (!isPost) {
          const s = session ?? sessions.create(false);
          return send(200, loginPage(s), undefined, session ? {} : { "set-cookie": cookie.set(s.id) });
        }
        if (limiter.blocked(ip)) return send(429, loginPage(session!, { error: "Too many attempts. Wait 15 minutes, then try again." }));
        if (!(await verifyPassword(form.get("password") ?? "", cfg.passwordHash))) {
          limiter.fail(ip);
          console.warn(`[operator] failed sign-in from ${ip}`);
          return send(401, loginPage(session!, { error: "That password isn't right." }));
        }
        limiter.succeed(ip);
        sessions.destroy(session!.id);
        const fresh = sessions.create(true);
        console.info(`[operator] signed in from ${ip}`);
        return redirect("/", { "set-cookie": cookie.set(fresh.id) });
      }
      if (path === "/logout" && isPost) {
        sessions.destroy(session!.id);
        return redirect("/login", { "set-cookie": cookie.clear() });
      }

      /* ---------------------------------------------------------- signed in only */
      if (!session?.authed) return isPost ? send(403, messagePage(null, "Your session ended", "Sign in again, then try once more.")) : redirect("/login");
      const s = session;
      const takeFlash = () => {
        const f = s.flash;
        delete s.flash;
        return f;
      };
      const render = (status: number, html: (sess: Session) => string) => {
        const f = takeFlash();
        const out = html(f ? { ...s, flash: f } : { ...s, flash: undefined });
        return send(status, out);
      };

      if (path === "/" && !isPost) {
        const q = (url.searchParams.get("q") ?? "").slice(0, 100);
        const all = await client.list();
        return render(200, (x) => orgsPage(x, searchOrgs(all, q), all.length, q));
      }
      if (path === "/orgs/new" && !isPost) return render(200, (x) => newOrgPage(x));
      if (path === "/orgs" && isPost) {
        const values = { name: one(form, "name", 80), slug: one(form, "slug", 30).toLowerCase(), ownerName: one(form, "ownerName", 80), ownerEmail: one(form, "ownerEmail", 200) };
        try {
          const r = await client.create({ name: values.name, slug: values.slug || undefined, ownerName: values.ownerName || undefined, ownerEmail: values.ownerEmail });
          console.info(`[operator] created ${r.org.slug} for ${r.owner.email}`);
          s.flash = ownerFlash(r, `Created ${r.org.name}.`);
          return redirect(`/orgs/${encodeURIComponent(r.org.id)}`);
        } catch (e) {
          if (!(e instanceof StudioError)) throw e;
          return render(e.status >= 500 ? 502 : 400, (x) => newOrgPage(x, { error: e.message, values }));
        }
      }

      const m = /^\/orgs\/([^/]+)(?:\/(suspend|reactivate|owners)(?:\/([^/]+)\/(resend))?)?$/.exec(path);
      if (m) {
        const id = decodeURIComponent(m[1]!);
        const action = m[2];
        const back = `/orgs/${encodeURIComponent(id)}`;
        if (!isPost && !action) {
          try {
            const o = await client.get(id);
            return render(200, (x) => orgPage(x, o));
          } catch (e) {
            if (e instanceof StudioError && e.status === 404) return send(404, messagePage(s, "Not found", "There's no such organization."));
            throw e;
          }
        }
        if (isPost && action) {
          const values = { name: one(form, "name", 80), email: one(form, "email", 200), reason: one(form, "reason", 500) };
          try {
            if (action === "suspend" && !m[3]) {
              const o = await client.suspend(id, values.reason || undefined);
              console.info(`[operator] suspended ${o.slug}`);
              s.flash = { kind: "ok", text: `${o.name} is suspended.` };
            } else if (action === "reactivate" && !m[3]) {
              const o = await client.reactivate(id);
              console.info(`[operator] reactivated ${o.slug}`);
              s.flash = { kind: "ok", text: `${o.name} is active again.` };
            } else if (action === "owners" && !m[3]) {
              const r = await client.addOwner(id, { name: values.name || undefined, email: values.email });
              console.info(`[operator] added owner ${r.owner.email} to ${r.org.slug}`);
              s.flash = ownerFlash(r, `${r.owner.email} is an owner of ${r.org.name} now.`);
            } else if (action === "owners" && m[4] === "resend") {
              const r = await client.resendSetup(id, decodeURIComponent(m[3]!));
              s.flash = {
                kind: "ok",
                text: r.emailed ? "A new setup link is on its way. The previous one no longer works." : "Email isn't set up on Carmia, so send this new link yourself. The previous one no longer works.",
                link: { label: "New setup link", href: r.setupLink },
              };
            } else return send(404, messagePage(s, "Not found", "There's nothing here."));
            return redirect(back);
          } catch (e) {
            if (!(e instanceof StudioError)) throw e;
            if (e.status === 404 && /organization/i.test(e.message)) return send(404, messagePage(s, "Not found", e.message));
            const o = await client.get(id).catch(() => null);
            if (!o) return send(502, messagePage(s, "Something went wrong", e.message));
            return render(e.status >= 500 ? 502 : 400, (x) => orgPage(x, o, { error: e.message, values }));
          }
        }
      }
      return send(404, messagePage(s, "Not found", "There's nothing here."));
    } catch (e) {
      if (e instanceof StudioError) return send(502, messagePage(null, "Carmia didn't answer", e.message));
      console.error("[operator]", e);
      return send(500, messagePage(null, "Something went wrong", "Try again. If it keeps happening, check the operator app's log."));
    }
  };
}
