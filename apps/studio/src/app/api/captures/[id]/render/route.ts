import { cspFor } from "@carmia/capture";
import { captureCaller, renderedCapture } from "@/lib/web-captures";

/**
 * A capture's document for viewers (the studio's capture pages). Loaded in an iframe sandboxed without
 * allow-scripts; the CSP below (and the <meta> one inside) allows no script and no outside request.
 *   GET /api/captures/<id>/render[?v=<version>]
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req);
  if (c instanceof Response) return new Response("Not found", { status: 404 });
  const v = Number(new URL(req.url).searchParams.get("v") ?? "") || undefined;
  const html = await c.run(() => renderedCapture(id, v));
  if (!html) return new Response("Not found", { status: 404 });
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `${cspFor("'self'")}; frame-ancestors 'self'`,
      "x-frame-options": "SAMEORIGIN",
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-cache",
      "referrer-policy": "no-referrer",
    },
  });
}
