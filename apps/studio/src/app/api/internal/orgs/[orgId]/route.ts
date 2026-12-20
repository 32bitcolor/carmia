import { addOwner, getOrg, OrgError, reactivateOrg, resendOwnerSetup, suspendOrg } from "@/lib/orgs";
import { internal, readJson, str } from "../handle";

type Ctx = { params: Promise<{ orgId: string }> };

/**
 * One organization (operator app only; see ../handle.ts).
 *   GET  /api/internal/orgs/<id> → { org }
 *   POST /api/internal/orgs/<id> { action: "suspend", reason? } | { action: "reactivate" }
 *                                 | { action: "add-owner", name?, email } | { action: "resend-setup", userId }
 */
export async function GET(req: Request, { params }: Ctx) {
  const { orgId } = await params;
  return internal(req, `get ${orgId}`, async () => ({ org: await getOrg(orgId) }));
}

export async function POST(req: Request, { params }: Ctx) {
  const { orgId } = await params;
  return internal(req, `change ${orgId}`, async () => {
    const b = await readJson(req);
    switch (b.action) {
      case "suspend":
        return { org: await suspendOrg(orgId, str(b.reason)) };
      case "reactivate":
        return { org: await reactivateOrg(orgId) };
      case "add-owner":
        return addOwner(orgId, { name: str(b.name), email: str(b.email) });
      case "resend-setup":
        return resendOwnerSetup(orgId, str(b.userId) ?? "");
      default:
        throw new OrgError("Unknown action.");
    }
  });
}
