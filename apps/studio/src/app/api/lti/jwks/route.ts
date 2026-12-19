import { jwks } from "@/lib/lti";

/** Carmia's LTI public keys: LMSs check our deep-link responses and grade requests with them. */
export async function GET() {
  return Response.json(await jwks(), { headers: { "cache-control": "public, max-age=3600" } });
}
