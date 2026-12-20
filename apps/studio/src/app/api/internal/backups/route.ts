import { audit } from "@/lib/audit";
import { rootPrisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import { agentAuthorized, homeOrgId } from "@/lib/orgs";
import { withOrg } from "@/lib/org-context";

/**
 * The host agent's nightly backup report (deploy/tenants/agent.py): { results: ["main: ok 380 KB", "tenant-x: FAILED …"] }.
 * The night goes in the install's first organization's audit log; its owners hear about failures and skips.
 */
export async function POST(req: Request) {
  if (!agentAuthorized(req)) return Response.json({ error: "Not found." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { results?: unknown };
  const results = Array.isArray(body.results) ? body.results.filter((r): r is string => typeof r === "string").map((r) => r.slice(0, 300)).slice(0, 200) : [];
  if (!results.length) return Response.json({ error: "Bad request." }, { status: 400 });
  const bad = results.filter((r) => /FAILED|SKIPPED/.test(r));
  const home = await homeOrgId();
  if (!home) return Response.json({ ok: true });
  await withOrg(home, async () => {
    await audit(null, bad.length ? "backup.failed" : "backup.completed", { type: "backup", label: `${results.length - bad.length} of ${results.length} databases` }, { results });
    if (!bad.length) return;
    const owners = await rootPrisma.membership.findMany({ where: { orgId: home, role: "OWNER", disabledAt: null, user: { disabledAt: null } }, select: { userId: true } });
    await notify(
      owners.map((o) => o.userId),
      {
        kind: "backup-failed",
        title: `Last night's backup: ${bad.length} of ${results.length} database${results.length === 1 ? "" : "s"} not backed up`,
        body: bad.join("\n").slice(0, 1000),
        href: "/admin/audit?action=backup.failed",
      },
    ).catch((e) => console.error("[backups] notify:", e instanceof Error ? e.message : e));
  });
  return Response.json({ ok: true });
}
