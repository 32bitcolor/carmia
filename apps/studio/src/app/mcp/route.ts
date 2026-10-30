import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { PUBLIC_URL, buildMcpServer } from "@/lib/mcp/server";
import { authenticateBearer } from "@/lib/tokens";

/**
 * The MCP endpoint (Streamable HTTP, stateless). Auth: Bearer token, either a
 * personal API token (Claude Code, scripts) or an OAuth access token (Claude.ai,
 * ChatGPT connectors). Unauthenticated requests get the RFC 9728 pointer to the
 * protected-resource metadata so clients can start OAuth.
 */
async function handle(req: Request) {
  const auth = await authenticateBearer(req.headers.get("authorization"));
  if (!auth) {
    return new Response(JSON.stringify({ error: "unauthorized", error_description: "Sign in with OAuth or send Authorization: Bearer <CourseForge API token>." }), {
      status: 401,
      headers: { "content-type": "application/json", "www-authenticate": `Bearer resource_metadata="${PUBLIC_URL}/.well-known/oauth-protected-resource/mcp"` },
    });
  }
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
