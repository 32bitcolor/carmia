import { AsyncLocalStorage } from "node:async_hooks";

/**
 * The organization a piece of work runs in (docs/research/hosted-orgs-plan.md §2).
 *
 * Paths without a browser session (MCP, SCIM, LTI, public links, OAuth, the scheduler) run their work inside
 * withOrg(orgId, fn). Pages, actions and routes with a browser session get the session's active organization.
 * Anything else has no organization, and every per-organization query throws: it fails closed.
 */
type Store = { orgId: string };
const g = globalThis as unknown as { __cfOrgAls?: AsyncLocalStorage<Store>; __cfOrgResolver?: () => Promise<string | null> };
const als = (g.__cfOrgAls ??= new AsyncLocalStorage<Store>());

export class NoOrgError extends Error {
  constructor() {
    super("No organization in this context: run the work inside withOrg(), or from a signed-in request.");
    this.name = "NoOrgError";
  }
}

/** Run fn with orgId as the active organization (also for everything it awaits or starts). */
export function withOrg<T>(orgId: string, fn: () => T): T {
  if (!orgId) throw new NoOrgError();
  return als.run({ orgId }, fn);
}

/** The explicit organization (withOrg), if any. */
export const explicitOrgId = () => als.getStore()?.orgId ?? null;

/** lib/auth.ts registers how a request's session maps to its active organization. */
export function setRequestOrgResolver(fn: () => Promise<string | null>) {
  g.__cfOrgResolver = fn;
}

/** The active organization, or throw. */
export async function activeOrgId(): Promise<string> {
  const explicit = explicitOrgId();
  if (explicit) return explicit;
  let resolver = g.__cfOrgResolver;
  if (!resolver) {
    await import("./auth");
    resolver = g.__cfOrgResolver;
  }
  const id = resolver ? await resolver() : null;
  if (!id) throw new NoOrgError();
  return id;
}
