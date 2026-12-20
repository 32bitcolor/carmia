import { createOrganization, listOrgs } from "@/lib/orgs";
import { internal, readJson, str } from "./handle";

/**
 * Organizations (operator app only; see ./handle.ts).
 *   GET  /api/internal/orgs → { orgs: [{ id, name, slug, status, owners, members, courses, createdAt, … }] }
 *   POST /api/internal/orgs { name, slug?, ownerName?, ownerEmail } → 201 { org, owner, setupLink, signInLink, emailed }
 * A new owner account gets a setup link (to choose a password; a week, once), emailed if email is set up and
 * returned either way. An existing account just joins as owner (setupLink null).
 */
export async function GET(req: Request) {
  return internal(req, "list", async () => ({ orgs: await listOrgs() }));
}

export async function POST(req: Request) {
  return internal(
    req,
    "create",
    async () => {
      const b = await readJson(req);
      return createOrganization({ name: str(b.name), slug: str(b.slug), ownerName: str(b.ownerName), ownerEmail: str(b.ownerEmail) });
    },
    201,
  );
}
