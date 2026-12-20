import "server-only";
import { createHash } from "node:crypto";
import { rootPrisma } from "./db";
import { withOrg } from "./org-context";

/**
 * Public links (review links, share links, live packages, file reviews, join codes) are unique across the install,
 * so the link itself names its organization: no subdomain needed. Their routes and pages run inside that
 * organization (docs/research/hosted-orgs-plan.md §5). The visitor's own session, if any, plays no part.
 */
export type LinkKind = "review" | "live" | "file-review" | "join";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** Matches no organization: a link that doesn't exist (or whose organization is suspended) finds nothing, and the route says so its usual way. */
export const NO_ORG = "-";

const active = { org: { status: "ACTIVE" as const } };

/** The organization a public link belongs to, or null. */
export async function orgOfLink(kind: LinkKind, token: string): Promise<string | null> {
  if (!token || token.length > 200) return null;
  const where = { tokenHash: sha(token), ...active };
  const row =
    kind === "review"
      ? await rootPrisma.reviewLink.findFirst({ where, select: { orgId: true } })
      : kind === "live"
        ? await rootPrisma.livePackage.findFirst({ where, select: { orgId: true } })
        : kind === "file-review"
          ? await rootPrisma.fileReview.findFirst({ where, select: { orgId: true } })
          : await rootPrisma.deckPresentation.findFirst({ where: { code: token.toUpperCase().replace(/[^A-Z0-9]/g, ""), ...active }, select: { orgId: true } });
  return row?.orgId ?? null;
}

/** Run fn in the organization a public link belongs to (or in no organization, so it finds nothing). */
export async function inLinkOrg<T>(kind: LinkKind, token: string, fn: () => T | Promise<T>): Promise<T> {
  return withOrg((await orgOfLink(kind, token)) ?? NO_ORG, fn);
}

type Handler<P, R> = (req: Request, ctx: { params: Promise<P> }) => R | Promise<R>;

/** Wrap a public route handler so it runs in its link's organization. `param` names the route's token segment. */
export function linkRoute<P extends Record<string, string>, R extends Response | undefined>(kind: LinkKind, param: keyof P & string, handler: Handler<P, R>) {
  return async (req: Request, ctx: { params: Promise<P> }): Promise<Response> => {
    const params = await ctx.params;
    return (await inLinkOrg(kind, params[param] ?? "", () => handler(req, { params: Promise.resolve(params) }))) as Response;
  };
}

/** The organization a live package belongs to, by id (LTI launches and player calls that carry the package id). */
export async function orgOfPackage(packageId: string): Promise<string | null> {
  return (await rootPrisma.livePackage.findFirst({ where: { id: packageId, ...active }, select: { orgId: true } }))?.orgId ?? null;
}

/** The organization a course belongs to (deep links switch to it; signed export links run in it). */
export async function orgOfCourse(courseId: string): Promise<string | null> {
  return (await rootPrisma.course.findFirst({ where: { id: courseId, ...active }, select: { orgId: true } }))?.orgId ?? null;
}
