import { readAsset } from "@/lib/assets";

/**
 * Serve an uploaded asset. Keys are 96-bit random names, so assets are
 * public-by-URL (like a CDN) and immutable.
 */
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) {
  const data = await readAsset((await params).key);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}
