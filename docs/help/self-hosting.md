---
title: Self-hosting Carmia
summary: Install with one command, first-run setup, email, upgrades, backups, the carmia command, configuration and what runs where.
section: Running Carmia
order: 1
---

Carmia is self-hosted: your courses, uploads and learner-facing exports stay on your servers. One command installs it with Docker.

## What you need

- A Linux machine or virtual machine with an x86-64 (Intel or AMD) processor, **4 GB of memory** (8 GB is comfortable for a team), 2 or more CPU cores and 20 GB of disk. Ubuntu, Debian, Fedora, RHEL-family and most others work.
- For HTTPS on the internet: a domain name pointing at the machine, with ports 80 and 443 open to it.

Docker isn't needed up front: the installer offers to install it.

## Install

Run this on the server:

```bash
curl -fsSL https://raw.githubusercontent.com/32bitcolor/carmia/main/deploy/selfhost/install.sh | sudo bash
```

The installer:

1. **Checks the machine**: processor, memory, disk, and Docker. If Docker is missing it offers to install it with Docker's official script.
2. **Asks how people will reach Carmia**: a domain name with automatic HTTPS (a free Let's Encrypt certificate that renews itself), this machine's own address over plain HTTP (a private network, or to try it out), or behind your own HTTPS proxy. For a domain, it checks that ports 80 and 443 are free and that the domain points to this machine, before anything starts.
3. **Writes the configuration** to `/opt/courseforge/.env`, with generated secrets, readable only by root.
4. **Downloads and starts Carmia**, waits until it answers, and for a domain, until HTTPS works.
5. **Offers nightly backups** (02:30, keeping the last 7).
6. **Prints a one-time setup link.**

It also installs the `carmia` command for everyday tasks (see below).

### Scripted installs

Pass options and `--yes` to answer nothing:

```bash
curl -fsSL https://raw.githubusercontent.com/32bitcolor/carmia/main/deploy/selfhost/install.sh | sudo bash -s -- --domain courses.example.com --backups --yes
```

| Option | What it does |
|---|---|
| `--domain NAME` | Serve `https://NAME` with a free, automatically renewed certificate. |
| `--url URL` | Serve at this address instead, such as `http://192.168.1.20` or `http://courses.lan:8080`. |
| `--port N` | The local HTTP port when not using `--domain` (default 80). |
| `--backups`, `--no-backups` | Turn nightly backups on or off (on by default, asked when run in a terminal). |
| `--yes` | Ask nothing: use the options and defaults, and install Docker if it's missing. |
| `--dir PATH` | Where to keep the settings and backups (default `/opt/courseforge`). |
| `--version TAG` | A specific release, such as `2.12.3`, instead of the latest. |
| `--source PATH` | Build from a Carmia checkout instead of downloading images (also the way to run on ARM64). |

**Behind your own HTTPS proxy** (a load balancer, nginx, Traefik or a Cloudflare Tunnel): choose option 3, or pass the public address and a free local port, such as `--url https://courses.example.com --port 8080`, then point the proxy at that port. The proxy must pass websockets through for `/collab`. Carmia takes visitors' addresses from the proxy's `X-Forwarded-For`. A proxy on a private network (a cloud load balancer, a tunnel, nginx on the same machine) is trusted by default; one with a public address needs listing in `TRUSTED_PROXIES`.

## First run

Open the setup link the installer printed (`https://your-host/setup?token=…`) and create your owner account. Setup then walks you through four short steps. You can skip any of them and come back from the home page, or change anything later in **Admin**.

1. **Organization:** its name, logo and time zone. Optionally, your website's address: Carmia reads its colors, fonts and logo into a [brand kit](/help/themes-and-brand-kits) that new courses start from.
2. **Email:** shows whether email is set up and sends you a test. If it isn't set up, it gives the two commands to run (see [Email](#email)).
3. **Team:** add people by email with a role (Editor, Viewer or Owner). Each gets a link to choose their own password, valid for 7 days. The links are emailed if email is set up; otherwise copy them and send them yourself.
4. **Get started:** add the sample course to see how a finished course is built, and connect an AI assistant (Claude, ChatGPT or Codex).

Lost the setup link? Run `sudo carmia setup-link`. It works until an owner account exists.

## The carmia command

| Command | What it does |
|---|---|
| `carmia status` | What's running, the version, free disk and the last backup |
| `carmia doctor` | Checks the containers, the address, DNS, the HTTPS certificate, email, disk, memory and backups, and says what to fix |
| `carmia upgrade [VERSION]` | Backs up, then updates to the latest release (or `VERSION`), keeping settings and data. Add `--backups` or `--no-backups` to change nightly backups |
| `carmia backup [--keep N]` | Backs up the database, uploads and settings to `/opt/courseforge/backups` |
| `carmia backups` | Lists the backups |
| `carmia restore FILE` | Puts a backup back, after backing up what's there now (`--yes` skips the question, for scripts) |
| `carmia logs [SERVICE]` | Follows the logs of `studio`, `collab`, `db`, `edge`, `renderer` or `player` |
| `carmia set NAME VALUE` | Changes one setting in `.env` and applies it |
| `carmia edit` | Opens `.env` in your editor, then applies it |
| `carmia setup-link` | The one-time link that creates the owner account |
| `carmia reset-two-factor EMAIL` | Lets someone locked out of [two-factor sign-in](/help/two-factor) back in with their password, when no other owner can |
| `carmia restart`, `stop`, `start` | What they say |

Run it with `sudo`.

## Email

Carmia emails invites, password resets, review requests and notifications. Without email everything still works; you pass invite and reset links on yourself. To set it up, use your mail provider's SMTP details:

```bash
sudo carmia set SMTP_URL 'smtps://USER:PASSWORD@smtp.example.com:465'
sudo carmia set MAIL_FROM 'Carmia <carmia@yourcompany.com>'
```

Use `smtps://…:465` for TLS, or `smtp://…:587` for STARTTLS. Write an `@` in a user name as `%40`. Some examples:

- Resend: `smtps://resend:API_KEY@smtp.resend.com:465`
- Amazon SES: `smtps://SMTP_USER:SMTP_PASSWORD@email-smtp.us-east-1.amazonaws.com:465`
- Postmark: `smtp://SERVER_TOKEN:SERVER_TOKEN@smtp.postmarkapp.com:587`

Send from an address on a domain your provider has verified. Then send yourself a test from **Admin → Settings → Notifications**, where owners also turn email notifications on or off.

## Upgrades

```bash
sudo carmia upgrade
```

It backs up first, downloads the new version, applies database migrations and restarts; settings and data are kept. Check **Admin → Overview** afterwards. `carmia status` and `/api/health` report the running version. (Running the install command again also upgrades.)

To move to a specific release, name it: `sudo carmia upgrade 2.12.3`. Carmia stays on it until you upgrade again; a plain `sudo carmia upgrade` always goes to the latest release.

**Upgrading from CourseForge (v1.x):** Carmia was called CourseForge until v2.0.0. Run the install command above: it fetches the new `compose.yml`, which pulls the `ghcr.io/32bitcolor/carmia-*` images (the old `courseforge-*` images stop at v1.5.0). Your folder (`/opt/courseforge`), database, uploads and secrets stay exactly where they are, so nothing needs moving. If you set `CF_IMAGE_PREFIX` yourself, change it to `ghcr.io/32bitcolor/carmia`.

## Backups

`sudo carmia backup` writes one file, `/opt/courseforge/backups/carmia-<date>.tar`, holding:

- the database (courses, members, comments, settings, the audit log);
- the uploads (images, videos, documents, fonts);
- the source content (reference files attached to courses);
- the settings, including the secrets that sessions, review links and live packages depend on.

Keep it private, and copy it to another machine: a backup on the same disk doesn't survive the disk. Nightly backups (turned on by the installer, or with `--backups`) keep the last 7.

To restore, on the same server or a fresh install: copy the file over, then run `sudo carmia restore carmia-<date>.tar`. It backs up the current data first, then puts back the database, the uploads and the secrets. The server's own address and database password are kept.

Individual courses can also be exported as course files (**Export → Course file**).

## Troubleshooting

Start with `sudo carmia doctor`: it checks everything and says what to fix. Common cases:

- **HTTPS doesn't work:** the domain's DNS must point to the server (an A record), and ports 80 and 443 must reach it from the internet (check the firewall and any cloud security group). The certificate is issued automatically once they do; see `carmia logs edge`.
- **"Setup link required":** open the full link, including `?token=…`. Run `sudo carmia setup-link` to see it.
- **Carmia doesn't start:** see `carmia logs studio`. If the machine has less than 4 GB of memory, give it more.
- **Out of disk:** remove old backups from `/opt/courseforge/backups` (after copying them elsewhere), and unused Docker images with `docker image prune`. Each service's log stops at 50 MB by itself.

## Configuration

Settings live in `/opt/courseforge/.env`. Change one with `sudo carmia set NAME VALUE`, or edit the file with `sudo carmia edit`; both apply the change.

| Setting | Meaning |
|---|---|
| `PUBLIC_URL` | The address people use, such as `https://courses.example.com`. Used for links, OAuth for AI assistants, signed export links and live packages. |
| `COLLAB_PUBLIC_URL` | The real-time editing address: `wss://` (or `ws://`) + your host + `/collab`. |
| `CF_SITE` | Your domain for automatic HTTPS, or `:80` for plain HTTP. |
| `CF_HTTP_PORT`, `CF_HTTPS_PORT` | The ports Carmia listens on (80 and 443). |
| `CF_VERSION` | The release to run (`latest` or a version). |
| `SETUP_TOKEN` | Protects the first-run setup page. |
| `TTS_BASE_URL`, `TTS_API_KEY`, `TTS_MODEL`, `TTS_VOICES` | Optional. AI voices for [block narration](/help/narration): the address of any OpenAI-compatible text-to-speech API (such as `https://api.openai.com/v1`, or a self-hosted Kokoro, Piper or LocalAI server), its key if it needs one, the model (default `tts-1`) and the voices to offer, comma-separated. Leave `TTS_BASE_URL` empty to turn AI voices off. |
| `SMTP_URL`, `MAIL_FROM` | Optional. Email notifications: your mail provider's SMTP address with its sign-in, like `smtps://user:password@smtp.example.com:465` (`smtp://…:587` for STARTTLS), and the sender, like `Carmia <courseforge@example.com>`. With [Resend](https://resend.com): `smtps://resend:<API key>@smtp.resend.com:465`, sending from a domain verified in Resend. Owners turn email on or off in **Admin → Settings → Notifications**. |
| `TRUSTED_PROXIES` | Optional. The proxies in front of Carmia (load balancers, tunnels) whose `X-Forwarded-For` entries are skipped when the studio works out a visitor's address for sign-in limits, sessions and the audit log: comma-separated addresses or ranges such as `203.0.113.0/24`, or `private` (the default) for private networks. The address a visitor writes into the header themselves is never used. |
| `SERVER_RECAPTURE` | Optional. `off` turns [server recapture](/help/server-recapture) off for everyone on this server, whatever an owner chooses. |
| `TRUST_CF_CONNECTING_IP` | Optional. Set to `1` only when nothing but Cloudflare can reach the server, to take the visitor's address from Cloudflare's `CF-Connecting-IP` header. |
| `CHROMIUM_SANDBOX` | Optional. The renderer's browser sandbox: `auto` (the default) uses it where the container allows and logs `Chromium sandbox off` when it can't, `on` refuses to run without it, `off` never tries. |
| `POSTGRES_PASSWORD`, `SESSION_SECRET`, `COLLAB_SECRET`, `INTERNAL_SECRET`, `RENDERER_SECRET` | Generated secrets. Don't change them on a running installation: changing `SESSION_SECRET` signs everyone out and breaks existing review links and live packages. |

Organization-wide policies (such as AI assistant access and review-link rules) are set in the studio under **Admin → Settings**.

## What runs

| Service | Role |
|---|---|
| `edge` | Caddy on ports 80 and 443: HTTPS, and routing `/collab` (websocket) to collaboration, `/demo/` to the player and everything else to the studio |
| `studio` | The web app and the MCP endpoint (Next.js) |
| `collab` | Real-time co-editing (Yjs) |
| `db` | PostgreSQL 17 |
| `migrate` | Applies database migrations on each start, then exits |
| `renderer` | Headless browser for PDFs, lesson previews and brand imports |
| `player` | The course player |

Live packages and the inline previews in AI assistants load courses from your server, so learners' browsers (and the AI app) must be able to reach `PUBLIC_URL`.

## Security notes

- Every browser session is server-side: owners can sign people out, and suspended members are locked out immediately.
- Review links are random, can have passwords and expiry, and can be turned off organization-wide.
- Uploaded documents are always served as downloads; embeds and code blocks run in sandboxed frames.
- AI assistants authenticate with OAuth or personal tokens, act with their member's role, and can be turned off.
- Keep `.env` private (the installer creates it readable only by its owner). Never commit it anywhere.
