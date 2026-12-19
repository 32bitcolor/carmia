import { audit } from "@/lib/audit";
import { notify, ownerIds } from "@/lib/notify";
import { agentAuthorized } from "@/lib/tenants";

/**
 * The host agent's nightly backup report (deploy/tenants/agent.py): { results: ["main: ok 380 KB", "tenant-x: FAILED …"] }.
 * Owners hear about failures and skips; a clean night only goes in the audit log.
 */
export async function POST(req: Request) {
  if (!agentAuthorized(req)) return Response.json({ error: "Not found." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { results?: unknown };
  const results = Array.isArray(body.results) ? body.results.filter((r): r is string => typeof r === "string").map((r) => r.slice(0, 300)).slice(0, 200) : [];
  if (!results.length) return Response.json({ error: "Bad request." }, { status: 400 });
  const bad = results.filter((r) => /FAILED|SKIPPED/.test(r));
  await audit(null, bad.length ? "backup.failed" : "backup.completed", { type: "backup", label: `${results.length - bad.length} of ${results.length} databases` }, { results });
  if (bad.length)
    await notify(await ownerIds(), {
      kind: "backup-failed",
      title: `Last night's backup: ${bad.length} of ${results.length} database${results.length === 1 ? "" : "s"} not backed up`,
      body: bad.join("\n").slice(0, 1000),
      href: "/admin/audit?action=backup.failed",
    }).catch((e) => console.error("[notify] backup:", e instanceof Error ? e.message : e));
  return Response.json({ ok: true });
}
