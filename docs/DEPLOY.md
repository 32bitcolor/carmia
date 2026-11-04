# Deploying CourseForge

This page is about our own dev and prod servers. Self-hosters use the one-line installer in `deploy/selfhost/` (see `docs/help/self-hosting.md`); its images are published by `.github/workflows/release-images.yml` on version tags.

Two Proxmox VMs on the homelab host (10.0.1.65), set up like Tavoro's:

| Env | VM | IP | Tracks | Public URL |
|---|---|---|---|---|
| dev | 112 `courseforge-dev` | 10.0.1.38 | `main` | courseforge-dev.lanternbay.net |
| prod | 113 `courseforge` | 10.0.1.39 | `prod` | courseforge.lanternbay.net |

Both run Ubuntu 24.04 (cloud image, 4 vCPU / 8 GB / 40 GB) with Docker, ufw (SSH and HTTP from 10.0.1.0/24 only), unattended upgrades and the QEMU guest agent. SSH: `ssh ladmin@10.0.1.38` with the m18 key. One-time setup: `deploy/provision-vm.sh`.

## Stack (docker compose)

| Service | Role |
|---|---|
| `edge` | nginx on :80. `/` → studio, `/collab` → collab (websocket), `/demo/` → player |
| `db` | Postgres 17 (volume `pgdata`) |
| `migrate` | One-shot `prisma migrate deploy`; studio and collab wait for it |
| `studio` | Next.js standalone server |
| `collab` | Hocuspocus (Yjs sync + persistence) |
| `player` | Static Phase-0 player demo |

Secrets live in `~/courseforge/.env` on each server (mode 600, never in git; see `.env.example`): `POSTGRES_PASSWORD`, `SESSION_SECRET`, `COLLAB_SECRET`, `COLLAB_PUBLIC_URL` (e.g. `wss://courseforge-dev.lanternbay.net/collab`), `SETUP_TOKEN`.

**First run:** the owner account is claimed at `/setup?token=<SETUP_TOKEN>`. Read the token with `ssh ladmin@10.0.1.38 'grep SETUP_TOKEN ~/courseforge/.env'`.

**Known:** a deploy restarts containers, so expect a few seconds of 502s. The edge proxy re-resolves containers per request, so it recovers on its own. Zero-downtime deploys come later.

## Push to deploy

The servers hold **no GitHub credentials**. Each has a bare repo (`~/courseforge.git`) whose `post-receive` hook checks out the pushed branch and runs `docker compose up -d --build`. Remotes are added by `deploy/setup-remote.sh`.

```bash
git push origin main && git push dev main     # ship to dev
deploy/promote.sh                             # promote main (or a given commit) to prod; also records origin/prod
curl http://10.0.1.38/version.json            # which commit is live
```

Each server logs deploys to `~/deploys.log`.

## Public hostnames (live)

As with Tavoro: a proxied CNAME on lanternbay.net to the `homelab` tunnel, plus a tunnel route via `cf-expose` on the Proxmox host:

```bash
# on root@10.0.1.65 (CNAMEs first: lanternbay.net has no wildcard)
cf-expose courseforge.lanternbay.net 10.0.1.39:80
cf-expose courseforge-dev.lanternbay.net 10.0.1.38:80
```
