---
title: Self-hosting CourseForge
summary: What runs where, installing with Docker Compose, configuration, first-run setup, backups and upgrades.
section: Self-hosting
order: 60
---

CourseForge is self-hosted: your courses, uploads and learner-facing exports stay on your servers.

## What runs

| Service | Role |
|---|---|
| `edge` | nginx on port 80: routes `/` to the studio, `/collab` (websocket) to collaboration, `/demo/` to the player |
| `studio` | The web app and the MCP endpoint (Next.js) |
| `collab` | Real-time co-editing (Yjs) |
| `db` | PostgreSQL 17 |
| `migrate` | Applies database migrations on each deploy, then exits |
| `renderer` | Headless browser for PDFs, lesson previews and brand imports |
| `player` | The course player |

A small virtual machine (4 vCPU, 8 GB RAM, 40 GB disk) is plenty for a team.

## Install

1. Install Docker with the Compose plugin.
2. Clone the repository and create `.env` from `.env.example`:

```bash
POSTGRES_PASSWORD=…        # openssl rand -base64 36
SESSION_SECRET=…
COLLAB_SECRET=…
INTERNAL_SECRET=…
SETUP_TOKEN=…              # protects first-run setup
PUBLIC_URL=https://courses.example.com
COLLAB_PUBLIC_URL=wss://courses.example.com/collab
```

3. Start it: `docker compose up -d --build`.
4. Put it behind HTTPS (a reverse proxy, a load balancer or a Cloudflare Tunnel) at `PUBLIC_URL`.

Keep `.env` private (mode 600). Never commit it.

## First run

Open `https://your-host/setup?token=<SETUP_TOKEN>` and create the first owner account. Setup closes once an owner exists. Then add members in **Admin → Members**.

## Backups

Back up two things:

- **The database** (courses, members, comments, settings, audit log): `docker compose exec db pg_dump -U courseforge courseforge > backup.sql`.
- **Uploads** (the `courseforge_assets` volume, mounted at `/data/assets` in the studio).

Individual courses can also be exported as course files (**Export → Course file**).

## Upgrades

Pull the new version and run `docker compose up -d --build`. Migrations run automatically; check **Admin → Overview** afterwards. `/api/health` reports the running version.

## Security notes

- Every browser session is server-side: owners can sign people out, and suspended members are locked out immediately.
- Review links are random, can have passwords and expiry, and can be turned off organisation-wide.
- Uploaded documents are always served as downloads; embeds and code blocks run in sandboxed frames.
- AI assistants authenticate with OAuth or personal tokens, act with their member's role, and can be turned off.
