import { cspFor } from "@carmia/capture";
import { draftHtml } from "@/lib/capture-edits";
import { pendingOf } from "@/lib/capture-recapture";
import { prisma } from "@/lib/db";
import { captureCaller, getHtml, renderedCapture, renderStored } from "@/lib/web-captures";

/**
 * A capture's document for viewers (the studio's capture pages), loaded in a sandboxed iframe. The CSP below (and the
 * <meta> one inside) allows no script and no outside request. In Safari it's what stops scripts: see captureSandbox.
 *   GET /api/captures/<id>/render[?v=<version>]   a version (default: the current one)
 *   GET /api/captures/<id>/render?draft=1          the current version with the editor's draft applied
 *   GET /api/captures/<id>/render?recapture=1      the recapture waiting to be kept (with its edits carried over)
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const c = await captureCaller(req);
  if (c instanceof Response) return new Response("Not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  const v = Number(q.get("v") ?? "") || undefined;
  const html = await c.run(async () => {
    if (q.get("draft") === "1") return renderStored((await draftHtml(id).catch(() => null))?.html ?? null);
    if (q.get("recapture") === "1") {
      const p = pendingOf((await prisma.webCapture.findUnique({ where: { id }, select: { recapture: true } }))?.recapture);
      return renderStored(p && (await getHtml(p.key)));
    }
    return renderedCapture(id, v);
  });
  if (!html) return new Response("Not found", { status: 404 });
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `${cspFor("'self'")}; frame-ancestors 'self'`,
      "x-frame-options": "SAMEORIGIN",
      "x-content-type-options": "nosniff",
      // no-transform: stops proxies (Cloudflare Email Obfuscation, Rocket Loader) rewriting the capture.
      "cache-control": "private, no-cache, no-transform",
      "referrer-policy": "no-referrer",
    },
  });
}
