import "server-only";
import { prisma } from "./db";

export interface AuditFilter {
  action?: string;
  actor?: string;
  from?: string;
  to?: string;
  q?: string;
}

/** Audit events matching a filter. `action` may be a category prefix such as "member.". */
export function auditWhere(f: AuditFilter) {
  return {
    ...(f.action && (f.action.endsWith(".") ? { action: { startsWith: f.action } } : { action: f.action })),
    ...(f.actor && { actorId: f.actor }),
    ...((f.from || f.to) && { at: { ...(f.from && { gte: new Date(f.from) }), ...(f.to && { lte: new Date(`${f.to}T23:59:59.999Z`) }) } }),
    ...(f.q && { OR: [{ targetLabel: { contains: f.q, mode: "insensitive" as const } }, { actorName: { contains: f.q, mode: "insensitive" as const } }] }),
  };
}

export const auditEvents = (f: AuditFilter, take: number, skip = 0) => prisma.auditEvent.findMany({ where: auditWhere(f), orderBy: { at: "desc" }, take, skip });
export const auditCount = (f: AuditFilter) => prisma.auditEvent.count({ where: auditWhere(f) });
