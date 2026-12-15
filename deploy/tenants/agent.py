#!/usr/bin/env python3
"""CourseForge tenant agent: runs on the server that hosts the main CourseForge install.

It asks the main install which hosted CourseForges to start or remove (GET /api/internal/tenants), and for each:
  provision: writes ~/tenants/<slug>/.env with fresh secrets, starts the stack (deploy/tenants/compose.yml) as
             project cft-<slug>, waits for /api/health, adds a proxied DNS record and a tunnel route for
             <slug>.<domain> → http://<LAN_IP>:<port>, then reports READY (the main install emails the owner).
  remove:    keeps a final database dump in ~/backups/tenants, takes the stack and its volumes down,
             removes the route and DNS record, then reports REMOVED.
It also notices when the main install's images change (a deploy) and restarts every tenant on them, which
runs each tenant's database migrations, and once a night (after BACKUP_HOUR, server time) dumps the main
install's database and every tenant's to ~/backups/nightly/<name>/, keeping the newest BACKUP_KEEP (7) of each.

Config: /etc/courseforge-tenants.env (chmod 600), read at start:
  CF_MAIN_URL            the main install, e.g. http://127.0.0.1 (its edge on this host)
  TENANT_AGENT_SECRET    shared with the main install's .env
  LAN_IP                 this host's LAN address, which the tunnel connects to
  CF_TOKEN               Cloudflare API token: Account › Cloudflare Tunnel: Edit, Zone › DNS: Edit for the domain
  CF_ACCOUNT, CF_TUNNEL  the tunnel's account and id
  CF_ZONE                the zone id of the tenant domain
  MAIN_DIR               the main install's checkout (default ~/courseforge): its .env supplies SMTP_URL/MAIL_FROM
  BACKUP_HOUR, BACKUP_KEEP, BACKUP_MIN_FREE_GB   nightly dumps: from 3 o'clock, keep 7, skip below 2 GB free
  NAS_TARGET, NAS_PORT, NAS_KEY                  optional off-server copy: after the dumps, rsync all of ~/backups
                         to NAS_TARGET (user@host) over SSH with NAS_KEY. On the far side, lock the key to one
                         folder with rrsync: command="rrsync -wo -no-del <dir>",restrict ssh-ed25519 …
Stdlib only. Run: python3 agent.py [--once] [--backup-now]
"""

import hashlib
import json
import os
import secrets
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HOME = Path.home()
CONF = Path(os.environ.get("TENANT_AGENT_CONF", "/etc/courseforge-tenants.env"))
TENANTS = HOME / "tenants"
BACKUPS = HOME / "backups" / "tenants"
NIGHTLY = HOME / "backups" / "nightly"
HERE = Path(__file__).resolve().parent
POLL = 15


def log(*a):
    print(time.strftime("%Y-%m-%dT%H:%M:%S"), *a, flush=True)


def read_env(path: Path) -> dict:
    out = {}
    if not path.exists():
        return out
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        out[k.strip()] = v.strip().strip('"').strip("'")
    return out


cfg = {**read_env(CONF), **{k: v for k, v in os.environ.items() if k.startswith(("CF_", "TENANT_", "LAN_IP", "MAIN_DIR"))}}
MAIN = cfg.get("CF_MAIN_URL", "http://127.0.0.1").rstrip("/")
SECRET = cfg.get("TENANT_AGENT_SECRET", "")
LAN_IP = cfg.get("LAN_IP", "")
MAIN_DIR = Path(cfg.get("MAIN_DIR", str(HOME / "courseforge")))
DRY = cfg.get("TENANT_AGENT_DRY_CF") == "1"  # tests: skip Cloudflare calls
BACKUP_HOUR = int(cfg.get("BACKUP_HOUR", "3"))
BACKUP_KEEP = max(1, int(cfg.get("BACKUP_KEEP", "7")))
BACKUP_MIN_FREE = float(cfg.get("BACKUP_MIN_FREE_GB", "2")) * 1024**3
NAS_TARGET = cfg.get("NAS_TARGET", "")
NAS_PORT = cfg.get("NAS_PORT", "22")
NAS_KEY = os.path.expanduser(cfg.get("NAS_KEY", "~/.ssh/nas_backup"))


def http(method, url, body=None, headers=None, timeout=30):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={"content-type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, {"error": raw.decode(errors="replace")[:300]}


def main_api(method, path, body=None):
    return http(method, f"{MAIN}{path}", body, {"authorization": f"Bearer {SECRET}"})


def report(tid, status, error=None):
    code, res = main_api("POST", f"/api/internal/tenants/{tid}", {"status": status, **({"error": error} if error else {})})
    if code != 200:
        log(f"report {tid} {status} -> {code} {res}")


def sh(*args, cwd=None, check=True, capture=True, timeout=900):
    r = subprocess.run(list(args), cwd=cwd, text=True, capture_output=capture, timeout=timeout)
    if check and r.returncode != 0:
        raise RuntimeError(f"{' '.join(args[:4])}… failed ({r.returncode}): {(r.stderr or r.stdout or '').strip()[-1500:]}")
    return r


def compose(slug, *args, **kw):
    d = TENANTS / slug
    return sh("docker", "compose", "-p", f"cft-{slug}", "-f", str(HERE / "compose.yml"), "--env-file", str(d / ".env"), *args, cwd=str(d), **kw)


# ------------------------------------------------------------------ Cloudflare


def cf(method, path, body=None):
    code, res = http(method, f"https://api.cloudflare.com/client/v4{path}", body, {"authorization": f"Bearer {cfg.get('CF_TOKEN', '')}"})
    if code >= 300 or not res.get("success", False):
        raise RuntimeError(f"Cloudflare {method} {path.split('?')[0]}: {code} {res.get('errors') or res}")
    return res.get("result")


def tunnel_path():
    return f"/accounts/{cfg['CF_ACCOUNT']}/cfd_tunnel/{cfg['CF_TUNNEL']}/configurations"


def route(host, service=None):
    """Add (service given) or remove (None) a tunnel ingress rule for host."""
    if DRY:
        return log(f"[dry] route {host} -> {service}")
    conf = (cf("GET", tunnel_path()) or {}).get("config") or {}
    ing = conf.get("ingress") or []
    rules = [r for r in ing if r.get("hostname") and r.get("hostname") != host]
    catch = [r for r in ing if not r.get("hostname")] or [{"service": "http_status:404"}]
    if service:
        rules.append({"hostname": host, "service": service})
    conf["ingress"] = rules + catch
    cf("PUT", tunnel_path(), {"config": conf})


def dns(host, present):
    if DRY:
        return log(f"[dry] dns {host} present={present}")
    zone = cfg["CF_ZONE"]
    existing = cf("GET", f"/zones/{zone}/dns_records?name={host}") or []
    target = f"{cfg['CF_TUNNEL']}.cfargotunnel.com"
    if present:
        if any(r.get("type") == "CNAME" and r.get("content") == target for r in existing):
            return
        if existing:
            raise RuntimeError(f"{host} already has a DNS record that isn't ours; not touching it.")
        cf("POST", f"/zones/{zone}/dns_records", {"type": "CNAME", "name": host, "content": target, "proxied": True, "comment": "CourseForge tenant (agent)"})
    else:
        for r in existing:
            if r.get("type") == "CNAME" and r.get("content") == target:
                cf("DELETE", f"/zones/{zone}/dns_records/{r['id']}")


# ------------------------------------------------------------------ work


def tenant_compose_cmd(slug):
    d = TENANTS / slug
    return ["docker", "compose", "-p", f"cft-{slug}", "-f", str(HERE / "compose.yml"), "--env-file", str(d / ".env")], d


def dump_db(compose_cmd, cwd, dest: Path):
    """pg_dump (custom format) streamed straight to a private file; removes a partial file on failure."""
    dest.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    tmp = dest.with_suffix(".partial")
    with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as f:
        p = subprocess.run([*compose_cmd, "exec", "-T", "db", "pg_dump", "-U", "courseforge", "-Fc", "courseforge"], cwd=str(cwd), stdout=f, stderr=subprocess.PIPE, timeout=1800)
    if p.returncode != 0 or tmp.stat().st_size == 0:
        tmp.unlink(missing_ok=True)
        raise RuntimeError(p.stderr.decode(errors="replace").strip()[-300:] or "empty dump")
    tmp.rename(dest)
    return dest


def mail_env():
    m = read_env(MAIN_DIR / ".env")
    return {k: m[k] for k in ("SMTP_URL", "MAIL_FROM") if m.get(k)}


def write_env(job):
    d = TENANTS / job["slug"]
    d.mkdir(parents=True, exist_ok=True, mode=0o700)
    env_file = d / ".env"
    old = read_env(env_file)
    tok = lambda: secrets.token_urlsafe(32)  # noqa: E731
    host = job["host"]
    env = {
        "POSTGRES_PASSWORD": old.get("POSTGRES_PASSWORD") or secrets.token_hex(24),
        "SESSION_SECRET": old.get("SESSION_SECRET") or tok(),
        "COLLAB_SECRET": old.get("COLLAB_SECRET") or tok(),
        "INTERNAL_SECRET": old.get("INTERNAL_SECRET") or tok(),
        "SETUP_TOKEN": job["setup_token"],
        "PUBLIC_URL": f"https://{host}",
        "COLLAB_PUBLIC_URL": f"wss://{host}/collab",
        "EDGE_PORT": str(job["port"]),
        "EDGE_CONF": str(MAIN_DIR / "deploy" / "edge.nginx.conf"),
        **mail_env(),
    }
    env_file.write_text("".join(f"{k}={v}\n" for k, v in env.items()))
    env_file.chmod(0o600)


def wait_healthy(port, timeout=240):
    end = time.time() + timeout
    while time.time() < end:
        try:
            code, res = http("GET", f"http://127.0.0.1:{port}/api/health", timeout=5)
            if code == 200 and res.get("ok"):
                return
        except Exception:  # noqa: BLE001 (not up yet)
            pass
        time.sleep(3)
    raise RuntimeError(f"The new install didn't answer on port {port} within {timeout} s.")


def create_owner(job):
    """The requester's owner account, from the name, email and password hash they gave at sign-up."""
    secret = read_env(TENANTS / job["slug"] / ".env")["INTERNAL_SECRET"]
    code, res = http("POST", f"http://127.0.0.1:{job['port']}/api/internal/bootstrap-owner", job["owner"], {"x-internal-secret": secret})
    if code != 200:
        raise RuntimeError(f"Couldn't create the owner account: {code} {res.get('error') or res}")


def provision(job):
    slug, host = job["slug"], job["host"]
    log(f"provision {host} on :{job['port']}")
    report(job["id"], "PROVISIONING")
    write_env(job)
    compose(slug, "up", "-d", "--remove-orphans")
    wait_healthy(job["port"])
    if job.get("owner"):
        create_owner(job)
    dns(host, True)
    route(host, f"http://{LAN_IP}:{job['port']}")
    report(job["id"], "READY")
    log(f"ready {host}")


def remove(job):
    slug, host = job["slug"], job["host"]
    log(f"remove {host}")
    d = TENANTS / slug
    route(host, None)
    dns(host, False)
    if (d / ".env").exists():
        BACKUPS.mkdir(parents=True, exist_ok=True, mode=0o700)
        try:
            dump = dump_db(*tenant_compose_cmd(slug), BACKUPS / f"{slug}-{time.strftime('%Y%m%d-%H%M%S')}.dump")
            log(f"final dump {dump}")
        except Exception as e:  # noqa: BLE001
            log(f"warning: no final dump for {slug}: {e}")
        compose(slug, "down", "-v", "--remove-orphans")
        (d / ".env").unlink()
    try:
        d.rmdir()
    except OSError:
        pass
    report(job["id"], "REMOVED")


def image_fingerprint():
    if not shutil.which("docker"):
        return ""
    r = sh("docker", "image", "inspect", "-f", "{{.Id}}", "courseforge-studio:latest", "courseforge-migrate:latest", "courseforge-collab:latest", "courseforge-renderer:latest", "courseforge-player:latest", check=False)
    return hashlib.sha256(r.stdout.encode()).hexdigest() if r.returncode == 0 else ""


def upgrade_all():
    for d in sorted(TENANTS.glob("*/.env")):
        slug = d.parent.name
        try:
            compose(slug, "up", "-d", "--remove-orphans")
            log(f"upgraded {slug}")
        except Exception as e:  # noqa: BLE001
            log(f"upgrade {slug} failed: {e}")


def copy_to_nas():
    """Copy all of ~/backups off the server. Adds and updates only: the far side keeps what's pruned here."""
    ssh = f"ssh -i {NAS_KEY} -p {NAS_PORT} -o BatchMode=yes -o ConnectTimeout=20"
    r = subprocess.run(
        ["rsync", "-a", "--chmod=D700,F600", "--exclude=*.partial", "--stats", "-e", ssh, f"{HOME / 'backups'}/", f"{NAS_TARGET}:"],
        capture_output=True, text=True, timeout=3600,
    )
    if r.returncode != 0:
        return f"nas copy: FAILED {(r.stderr or r.stdout).strip()[-300:]}"
    sent = next((l.split(":", 1)[1].strip() for l in r.stdout.splitlines() if l.startswith("Number of regular files transferred")), "?")
    return f"nas copy: ok {sent} file(s) sent"


def nightly(force=False):
    """Once a night: dump the main install and every tenant, keep the newest BACKUP_KEEP of each."""
    today = time.strftime("%Y-%m-%d")
    stamp = NIGHTLY / ".last"
    if not force and (time.localtime().tm_hour < BACKUP_HOUR or (stamp.exists() and stamp.read_text().strip() == today)):
        return
    NIGHTLY.mkdir(parents=True, exist_ok=True, mode=0o700)
    targets = [("main", ["docker", "compose"], MAIN_DIR)] + [(f"tenant-{e.parent.name}", *tenant_compose_cmd(e.parent.name)) for e in sorted(TENANTS.glob("*/.env"))]
    results = []
    for name, cmd, cwd in targets:
        d = NIGHTLY / name
        if shutil.disk_usage(HOME).free < BACKUP_MIN_FREE:
            # Make room from this target's own oldest dumps first; never below one.
            old = sorted(d.glob(f"{name}-*.dump"))
            for f in old[: max(0, len(old) - 1)][:1]:
                f.unlink()
            if shutil.disk_usage(HOME).free < BACKUP_MIN_FREE:
                results.append(f"{name}: SKIPPED, under {BACKUP_MIN_FREE / 1024**3:.0f} GB free")
                continue
        try:
            dest = dump_db(cmd, cwd, d / f"{name}-{time.strftime('%Y%m%d-%H%M')}.dump")
            for f in sorted(d.glob(f"{name}-*.dump"))[:-BACKUP_KEEP]:
                f.unlink()
            results.append(f"{name}: ok {dest.stat().st_size // 1024} KB")
        except Exception as e:  # noqa: BLE001
            results.append(f"{name}: FAILED {e}")
    if NAS_TARGET:
        results.append(copy_to_nas())
    for r in results:
        log(f"nightly backup {r}")
    # Tell the main install (it notifies owners when anything failed); a failure here is only logged.
    try:
        code, res = main_api("POST", "/api/internal/backups", {"results": results})
        if code != 200:
            log(f"backup report: {code} {res}")
    except Exception as e:  # noqa: BLE001
        log(f"backup report failed: {e}")
    (NIGHTLY / "STATUS").write_text(f"{time.strftime('%Y-%m-%dT%H:%M:%S')}\n" + "\n".join(results) + "\n")
    stamp.write_text(today)


def tick(state):
    code, res = main_api("GET", "/api/internal/tenants")
    if code != 200:
        log(f"main install: {code} {res}")
        return
    for job in res.get("work", []):
        try:
            provision(job) if job["action"] == "provision" else remove(job)
        except Exception as e:  # noqa: BLE001
            log(f"{job['action']} {job['host']} failed: {e}")
            report(job["id"], "FAILED", str(e))
    fp = image_fingerprint()
    if fp and state.get("fp") and fp != state["fp"]:
        log("main install's images changed: upgrading tenants")
        upgrade_all()
    if fp:
        state["fp"] = fp


def main():
    if len(SECRET) < 32:
        sys.exit("TENANT_AGENT_SECRET (32+ chars) is required")
    if not DRY and not all(cfg.get(k) for k in ("CF_TOKEN", "CF_ACCOUNT", "CF_TUNNEL", "CF_ZONE")):
        sys.exit("CF_TOKEN, CF_ACCOUNT, CF_TUNNEL and CF_ZONE are required")
    if not LAN_IP:
        sys.exit("LAN_IP is required")
    os.umask(0o077)  # tenant settings and database dumps hold secrets and customer data
    TENANTS.mkdir(exist_ok=True, mode=0o700)
    state = {"fp": image_fingerprint()}
    log(f"agent up: {MAIN}, {len(list(TENANTS.glob('*/.env')))} tenant(s)")
    if "--backup-now" in sys.argv:
        return nightly(force=True)
    while True:
        try:
            tick(state)
        except Exception as e:  # noqa: BLE001
            log(f"tick failed: {e}")
        try:
            nightly()
        except Exception as e:  # noqa: BLE001
            log(f"nightly backup failed: {e}")
        if "--once" in sys.argv:
            return
        time.sleep(POLL)


if __name__ == "__main__":
    main()
