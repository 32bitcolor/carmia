import { agentAuthorised, agentWork, signupEnabled } from "@/lib/tenants";

/** The host agent (deploy/tenants/agent.py) asks for installs to start or remove. Bearer TENANT_AGENT_SECRET. */
export async function GET(req: Request) {
  if (!signupEnabled() || !agentAuthorised(req)) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json({ work: await agentWork() });
}
