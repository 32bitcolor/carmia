import QRCode from "qrcode";
import { normalizeCode } from "@/lib/live-checkpoints";
import { PUBLIC_URL } from "@/lib/public-url";
import { linkRoute } from "@/lib/org-links";

/** Public: a QR code (SVG) for /join/<code>, shown on the presenter's screen. */
async function GET_handler(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  if (code.length !== 6) return new Response("Not found", { status: 404 });
  const svg = await QRCode.toString(`${PUBLIC_URL}/join/${code}`, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400" } });
}

// Runs in the organization the link belongs to (lib/org-links.ts).
export const GET = linkRoute("join", "code", GET_handler);
