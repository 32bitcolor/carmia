import "server-only";
import { rootPrisma } from "./db";
import { publicFetch } from "./net";

/**
 * Requests to what an organization's owner connects: its sign-in provider and its LMS. On a server for one
 * organization those may well be on the same private network, so any address goes. On a server with several, an owner
 * isn't the operator: only public addresses, so nobody can point Carmia at the machines around it. The operator can
 * allow private ones there too with ALLOW_PRIVATE_CONNECTIONS=1.
 */
const g = globalThis as { __cfManyOrgs?: { at: number; many: boolean } };

async function manyOrgs() {
  if (!g.__cfManyOrgs || Date.now() - g.__cfManyOrgs.at > 60_000) g.__cfManyOrgs = { at: Date.now(), many: (await rootPrisma.organization.count()) > 1 };
  return g.__cfManyOrgs.many;
}

export async function connectionFetch(url: string | URL, init?: Parameters<typeof publicFetch>[1]): Promise<Response> {
  return process.env.ALLOW_PRIVATE_CONNECTIONS === "1" || !(await manyOrgs()) ? fetch(url, init) : publicFetch(url, init);
}
