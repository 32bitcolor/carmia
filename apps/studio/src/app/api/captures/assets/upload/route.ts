import { CAPTURE_LIMITS } from "@carmia/capture";
import { captureCaller, storeCaptureImage } from "@/lib/web-captures";
import { errorText } from "@/lib/error-text";

/** An image for the capture editor (Replace image, Background): multipart `file` → { sha256, mime }. */
export async function POST(req: Request) {
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  if (Number(req.headers.get("content-length") ?? 0) > CAPTURE_LIMITS.asset + 64 * 1024) return Response.json({ error: "That image is too large (20 MB at most)." }, { status: 413 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") return Response.json({ error: "Send the image as a multipart field named file." }, { status: 400 });
  if (file.size > CAPTURE_LIMITS.asset) return Response.json({ error: "That image is too large (20 MB at most)." }, { status: 413 });
  const data = Buffer.from(await file.arrayBuffer());
  return c.run(async () => {
    try {
      const { sha256, mime } = await storeCaptureImage(data);
      return Response.json({ sha256, mime }, { status: 201 });
    } catch (e) {
      return Response.json({ error: errorText(e, "That image couldn't be saved.") }, { status: 415 });
    }
  });
}
