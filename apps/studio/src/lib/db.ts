import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { activeOrgId } from "./org-context";
import { ORG_SCOPE, scopeArgs } from "./org-scope-map";

// Prisma 7 requires a driver adapter.
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL ?? "" });
const g = globalThis as unknown as { prismaRoot?: ReturnType<typeof connect> };

/**
 * Whole courses, which can run to megabytes. Reads leave them out unless they ask (`select: { yjsState: true }`, or
 * `omit: { yjsState: false }` for the whole row), so a list or a launch never loads them by accident.
 */
const WHOLE_COURSES = { course: { yjsState: true }, livePackage: { snapshot: true, editions: true }, reviewLink: { snapshot: true }, reviewVersion: { snapshot: true } } as const;
const connect = () => new PrismaClient({ adapter, omit: WHOLE_COURSES });

/**
 * The unscoped client: sees every organization. Only for install-level paths (sign-in, session and token
 * lookups, resolving a public link's organization, the internal organizations API, the scheduler's organization loop).
 * org-scope-map.test.ts lists the files allowed to import it.
 */
export const rootPrisma = g.prismaRoot ?? connect();
if (process.env.NODE_ENV !== "production") g.prismaRoot = rootPrisma;

/**
 * The client everything else uses: every query is limited to the active organization (lib/org-context.ts),
 * per the scoping map (lib/org-scope-map.ts). With no active organization, per-organization queries throw.
 */
export const prisma = rootPrisma.$extends({
  name: "org-scope",
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        if (ORG_SCOPE[model as keyof typeof ORG_SCOPE] === "global") return query(args);
        const orgId = await activeOrgId();
        return query(scopeArgs(model, operation, args as Record<string, unknown>, orgId) as typeof args);
      },
    },
  },
});
