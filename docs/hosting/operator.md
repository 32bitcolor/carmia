<!-- Hosting docs: for whoever runs the server, not the in-app help center. -->

# The operator app (hosted service only)

`apps/operator` is a small private admin app for whoever runs a hosted, multi-organization Carmia (web.carmia.io). It's the only way to create and manage organizations:

- **Organizations:** the list, with search by name, sign-in name or owner. Each row shows status, owners, member and course counts, and when it was created.
- **New organization:** a name, an optional sign-in name (made from the name if blank), and the first owner's name and email.
- **An organization's page:** its owners, **Add owner**, **Resend setup link**, **Suspend** (with a reason) and **Reactivate**.

The product itself has no organization sign-up, no organizations admin and no operator role. A self-hosted Carmia is one organization. Anyone who wants several separate tenants on their own hardware runs several servers. The operator app is not part of `deploy/selfhost` or `deploy/tenants`.

## How it works

The operator app has no database. It talks to the studio only through the studio's internal API, `/api/internal/orgs`:

| Call | What it does |
| --- | --- |
| `GET /api/internal/orgs` | Every organization with its owners, member and course counts. |
| `POST /api/internal/orgs` `{ name, slug?, ownerName?, ownerEmail }` | Creates an organization and its first owner. |
| `GET /api/internal/orgs/<id>` | One organization. |
| `POST /api/internal/orgs/<id>` `{ action: "suspend", reason? }`, `{ action: "reactivate" }`, `{ action: "add-owner", name?, email }`, `{ action: "resend-setup", userId }` | Changes it. |

Calls carry `Authorization: Bearer <INTERNAL_SECRET>`. The secret is compared in constant time and must be at least 32 characters; without it, the API answers a bare 404.

The internal API is also closed at the edge. `deploy/edge.nginx.conf` refuses every `/api/internal/` request that comes through Cloudflare or names a public host. The only requests that get through are addressed to the server itself (Host `127.0.0.1` or `localhost`) with no Cloudflare headers, which is how the host agent sends its backup reports. `deploy/check-edge.sh` runs the edge config in nginx and probes it, including the tricky spellings (`//api/internal`, `%69nternal`, `/x/../api/internal`). Run it after any edge change.

Every change is written to that organization's **Admin → Audit log**, as "Carmia service", and to both servers' logs.

**A new owner** gets an account without a password, and a **setup link**: the studio's password page, valid once, for a week.
- If email is set up on the studio (`SMTP_URL`, `MAIL_FROM`), the link is emailed to them.
- Either way, the operator app shows it once, so you can send it yourself.
- **Resend setup link** makes a new link, and the old one stops working.
- Someone who already has a Carmia account (same email) just joins as an owner and keeps their password.

## Setting it up

1. **Make a password hash.** On any machine with Node 24+:

   ```bash
   pnpm --filter @carmia/operator hash-password      # type it twice; it isn't shown
   # or, on the server:
   docker compose --profile hosted run --rm operator node src/hash-password.ts
   ```

   Use a long password (12 characters at least; a passphrase is better). The output is one line, `OPERATOR_PASSWORD_HASH=scrypt:…`. It has no `$`, so it can go into `.env` as is.

2. **Add it to the server's `.env`**, next to the existing `INTERNAL_SECRET`, which the operator app shares with the studio:

   ```bash
   OPERATOR_PASSWORD_HASH=scrypt:32768:8:1:…
   OPERATOR_HOST=10.0.1.39        # the address it listens on: LAN or VPN, never public
   OPERATOR_PORT=3400
   # OPERATOR_SECURE_COOKIE=0     # only if you open it over plain http (see below)
   ```

3. **Start it** with the `hosted` profile. Without the profile it doesn't start, so a plain `docker compose up -d` leaves it off:

   ```bash
   docker compose --profile hosted up -d operator
   ```

4. Open `http://<OPERATOR_HOST>:3400` from that network and sign in.

## Keep it off the internet

- **Bind it to a private address.** The compose file publishes its port on `OPERATOR_HOST` only (default `127.0.0.1`). Use the server's LAN address, or its VPN address (WireGuard, Tailscale), never `0.0.0.0` or a public IP. With `127.0.0.1`, reach it through an SSH tunnel: `ssh -L 3400:127.0.0.1:3400 server`, then open http://localhost:3400.
- **Never put it behind the edge or Cloudflare.** It isn't in `deploy/edge.nginx.conf`, and it shouldn't get a tunnel route or a DNS name.
- **Outside Docker**, `OPERATOR_BIND=<address>:<port>` picks the address (default `127.0.0.1:3400`). Set `STUDIO_INTERNAL_URL` to the studio, e.g. `http://127.0.0.1:3000`, and give it the same `INTERNAL_SECRET`. Run it with `node apps/operator/src/server.ts`.

## Signing in

- One operator password, checked against its scrypt hash. To change it, make a new hash and restart the app.
- Sessions live in the app's memory, so a restart signs you out. They end after 2 hours idle, or 12 hours after signing in. **Sign out** ends one straight away.
- The session cookie is `HttpOnly`, `SameSite=Strict` and, by default, `Secure` with the `__Host-` prefix. Browsers only send `Secure` cookies over HTTPS (and to `localhost`). If you open the app over plain `http://` on a LAN or VPN address, set `OPERATOR_SECURE_COOKIE=0`. Better still, put TLS in front of it on that private network (for example `tailscale serve`).
- Every form carries a CSRF token tied to your session, and posts from another origin are refused.
- After 5 wrong passwords from one address in 15 minutes, or 20 overall, sign-in stops working for 15 minutes, even with the right password.
- Pages are served with a strict Content Security Policy and no scripts.

## Developing

```bash
pnpm --filter @carmia/operator hash-password                   # make a hash for local use
OPERATOR_PASSWORD_HASH=… INTERNAL_SECRET=… STUDIO_INTERNAL_URL=http://localhost:3100 \
  OPERATOR_SECURE_COOKIE=0 pnpm --filter @carmia/operator dev  # http://127.0.0.1:3400
```

Unit tests (sign-in, CSRF, rate limit, API client) run with the root `pnpm test`. The end-to-end spec is `apps/studio/tests/operator-app.spec.ts`. It needs the studio and the operator app running, with `OPERATOR_URL`, `OPERATOR_PASSWORD`, `INTERNAL_SECRET` and `DATABASE_URL`.
