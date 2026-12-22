import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildMcpServer } from "@/lib/mcp/server";
import { PUBLIC_URL } from "@/lib/public-url";
import { authenticateBearer, bearerProblem, type TokenAuth } from "@/lib/tokens";
import { withOrg } from "@/lib/org-context";

/**
 * The MCP endpoint (Streamable HTTP, stateless). Auth: Bearer token, either a
 * personal API token (Claude Code, scripts) or an OAuth access token (Claude.ai,
 * ChatGPT connectors). Unauthenticated requests get the RFC 9728 pointer to the
 * protected-resource metadata so clients can start OAuth.
 */
async function handle(req: Request) {
  const auth = await authenticateBearer(req.headers.get("authorization"));
  if (!auth) {
    return new Response(JSON.stringify({ error: "unauthorized", error_description: (await bearerProblem(req.headers.get("authorization"))) ?? "Sign in with OAuth or send Authorization: Bearer <Carmia API token>." }), {
      status: 401,
      headers: { "content-type": "application/json", "www-authenticate": `Bearer resource_metadata="${PUBLIC_URL}/.well-known/oauth-protected-resource/mcp"` },
    });
  }
  // Every tool runs in the token's organization.
  return withOrg(auth.user.orgId, () => serve(req, auth));
}

async function serve(req: Request, auth: TokenAuth) {
  const server = buildMcpServer(auth);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req, { authInfo: { token: auth.tokenId, clientId: auth.agent, scopes: ["courses"] } });
  } finally {
    // Stateless: close after the response is produced.
    queueMicrotask(() => void server.close());
  }
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
