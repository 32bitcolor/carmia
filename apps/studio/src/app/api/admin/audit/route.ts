import { AUDIT_LABELS, type AuditAction } from "@/lib/audit";
import { auditEvents, type AuditFilter } from "@/lib/audit-query";
import { currentUser } from "@/lib/auth";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v);
  // Quote everything, and defuse spreadsheet formulas.
  return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** The audit log (with the page's filters) as CSV, for owners. */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user || user.role !== "OWNER") return new Response("Forbidden", { status: 403 });
  const p = new URL(req.url).searchParams;
  const f: AuditFilter = { action: p.get("action") ?? undefined, actor: p.get("actor") ?? undefined, from: p.get("from") ?? undefined, to: p.get("to") ?? undefined, q: p.get("q") ?? undefined };
  const rows = await auditEvents(f, 50_000);
  const lines = [
    ["time_utc", "actor", "action", "description", "target_type", "target", "ip", "detail"].map(cell).join(","),
    ...rows.map((e) => [e.at.toISOString(), e.actorName, e.action, AUDIT_LABELS[e.action as AuditAction] ?? e.action, e.targetType, e.targetLabel, e.ip, e.detail].map(cell).join(",")),
  ];
  return new Response(lines.join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="courseforge-audit-${new Date().toISOString().slice(0, 10)}.csv"` } });
}
