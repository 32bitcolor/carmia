import { audit } from "@/lib/audit";
import { ownersOf } from "@/lib/backup-watch";
import { notify } from "@/lib/notify";
import { backupAuthorized, homeOrgId } from "@/lib/orgs";
import { withOrg } from "@/lib/org-context";

/**
 * The nightly backup job's report (deploy/backup/nightly.sh): { results: ["backup: ok (database 1.0M, …)", "copy off this server: FAILED …"] }.
 * The night goes in the install's first organization's audit log; its owners hear about failures and skips.
 */
export async function POST(req: Request) {
  if (!backupAuthorized(req)) return Response.json({ error: "Not found." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { results?: unknown };
  const results = Array.isArray(body.results) ? body.results.filter((r): r is string => typeof r === "string").map((r) => r.slice(0, 300)).slice(0, 200) : [];
  if (!results.length) return Response.json({ error: "Bad request." }, { status: 400 });
  const bad = results.filter((r) => /FAILED|SKIPPED/.test(r));
  const home = await homeOrgId();
  if (!home) return Response.json({ ok: true });
  await withOrg(home, async () => {
    await audit(null, bad.length ? "backup.failed" : "backup.completed", { type: "backup", label: bad.length ? "Problems" : "OK" }, { results });
    if (!bad.length) return;
    await notify(
      await ownersOf(home),
      {
        kind: "backup-failed",
        title: "Last night's backup had a problem",
        body: bad.join("\n").slice(0, 1000),
        href: "/admin/audit?action=backup.failed",
      },
    ).catch((e) => console.error("[backups] notify:", e instanceof Error ? e.message : e));
  });
  return Response.json({ ok: true });
}
