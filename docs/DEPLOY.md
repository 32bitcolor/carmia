# Deploying Carmia

This page is about our own dev and prod servers. Self-hosters use the one-line installer in `deploy/selfhost/` (see `docs/help/self-hosting.md`); its images are published by `.github/workflows/release-images.yml` on version tags.

Two servers on the homelab host (10.0.1.65). Test tracks `main` (`git push test main`); prod runs what `deploy/promote.sh` promotes:

| Env | VM | IP | Tracks | Public URL |
|---|---|---|---|---|
| prod | 113 `courseforge` | 10.0.1.39 | `prod` | web.carmia.io (courseforge.lanternbay.net redirects here) |
| test | LXC 111 `carmia-test` | 10.0.1.60 | `main` | test.carmia.io |

Prod runs Ubuntu 24.04 (cloud image, 4 vCPU / 8 GB / 40 GB) with Docker, ufw (SSH and HTTP from 10.0.1.0/24 only), unattended upgrades and the QEMU guest agent. SSH: `ssh ladmin@10.0.1.39` with the m18 key. Test is an unprivileged Debian 13 LXC (4 cores / 8 GB / 40 GB, nesting+keyctl for Docker, Docker CE from download.docker.com), `ssh ladmin@10.0.1.60`; its `.env` has its own secrets, no SMTP and no hosted sign-up. One-time setup: `deploy/provision-vm.sh`.

## Stack (docker compose)

| Service | Role |
|---|---|
| `edge` | nginx on :80. `/` → studio, `/collab` → collab (websocket), `/demo/` → player |
| `db` | Postgres 17 (volume `pgdata`) |
| `migrate` | One-shot `prisma migrate deploy`; studio and collab wait for it |
| `studio` | Next.js standalone server |
| `collab` | Hocuspocus (Yjs sync + persistence) |
| `player` | Static Phase-0 player demo |
| `operator` | Hosted service only (`--profile hosted`): the private operator app that creates and manages organizations. On a LAN/VPN address, never through the edge. See [hosting/operator.md](hosting/operator.md) |

Secrets live in `~/courseforge/.env` on each server (mode 600, never in git; see `.env.example`): `POSTGRES_PASSWORD`, `SESSION_SECRET`, `COLLAB_SECRET`, `COLLAB_PUBLIC_URL` (e.g. `wss://web.carmia.io/collab`), `SETUP_TOKEN`.

**First run:** the owner account is claimed at `/setup?token=<SETUP_TOKEN>`. Read the token with `ssh ladmin@10.0.1.39 'grep SETUP_TOKEN ~/courseforge/.env'`.

**Internal API:** the edge refuses `/api/internal/` from the internet. After any change to `deploy/edge.nginx.conf`, run `deploy/check-edge.sh` (needs docker or podman); after any change to `deploy/selfhost/Caddyfile`, `deploy/selfhost/check-caddy.sh`. Nightly backups: [hosting/backups.md](hosting/backups.md).

**Known:** a deploy restarts containers, so expect a few seconds of 502s. The edge proxy re-resolves containers per request, so it recovers on its own. Zero-downtime deploys come later.

## Push to deploy

The servers hold **no GitHub credentials**. Each has a bare repo (`~/courseforge.git`) whose `post-receive` hook checks out the pushed branch and runs `docker compose up -d --build`. Remotes are added by `deploy/setup-remote.sh`.

```bash
git push origin main                          # record it on GitHub
git push test main                            # deploy main to test.carmia.io
deploy/promote.sh                             # promote main (or a given commit) to prod; also records origin/prod
curl https://web.carmia.io/api/health         # which commit is live
```

`promote.sh` refuses a commit until its **CI** and **Browsers** runs on `main` have passed. A security fix mustn't be public before it's live, so it can't wait for those: run the same tests against the test server, then `deploy/promote.sh --unchecked "<why>" <commit>`, and push `main` afterwards.

Base images and GitHub Actions are pinned to exact versions; Dependabot proposes newer ones monthly.

Each server logs deploys to `~/deploys.log`.

## Public hostnames (live)

`carmia.io` is a zone in the homelab Cloudflare account. The app is a proxied CNAME to the `homelab` tunnel plus a tunnel route via `cf-expose` on the Proxmox host:

```bash
# on root@10.0.1.65 (carmia.io has no wildcard: create the CNAME first)
cf-expose web.carmia.io 10.0.1.39:80
cf-expose courseforge.lanternbay.net 10.0.1.39:80   # old name; the edge redirects it to web.carmia.io
cf-expose test.carmia.io 10.0.1.60:80               # test environment
```

`carmia.io` and `www.carmia.io` are reserved for the public product website (not the app).
