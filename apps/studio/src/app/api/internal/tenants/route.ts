import { agentAuthorized } from "@/lib/orgs";

/**
 * Retired: organizations live in this install now (docs/research/hosted-orgs-plan.md §9), so the host agent
 * (deploy/tenants/agent.py) never has installs to start or remove. It still polls here before its nightly
 * backups; an empty list keeps it quiet.
 */
export async function GET(req: Request) {
  if (!agentAuthorized(req)) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json({ work: [] });
}
