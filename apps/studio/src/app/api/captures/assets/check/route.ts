import { prisma } from "@/lib/db";
import { captureCaller, isSha } from "@/lib/web-captures";

/** Which of these files does this organization not have yet? { sha256: [...] } → { missing: [...] } */
export async function POST(req: Request) {
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  const body = (await req.json().catch(() => null)) as { sha256?: unknown } | null;
  const list = Array.isArray(body?.sha256) ? [...new Set(body.sha256.filter((s): s is string => typeof s === "string" && isSha(s)))].slice(0, 5000) : [];
  return c.run(async () => {
    const have = await prisma.webCaptureAsset.findMany({ where: { sha256: { in: list } }, select: { sha256: true } });
    const got = new Set(have.map((h) => h.sha256));
    return Response.json({ missing: list.filter((s) => !got.has(s)) });
  });
}
