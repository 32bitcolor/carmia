import mammoth from "mammoth";
import { htmlToCourse } from "./html.ts";
import { Report, type ImportMedia, type ImportResult } from "./types.ts";

/** Word styles → HTML the shared converter understands (Title / Subtitle, callout-ish styles, code). */
const STYLE_MAP = [
  "p[style-name='Title'] => h1.cf-title:fresh",
  "p[style-name='Subtitle'] => p.cf-subtitle:fresh",
  "p[style-name='Quote'] => blockquote > p:fresh",
  "p[style-name='Intense Quote'] => blockquote > p:fresh",
  "p[style-name='Code'] => pre:separator('\\n')",
  "p[style-name='HTML Preformatted'] => pre:separator('\\n')",
  "r[style-name='Code'] => code",
  "r[style-name='HTML Code'] => code",
  "p[style-name='Caption'] => p.cf-caption:fresh",
];

/**
 * Word (.docx) → course. Heading 1 / Heading 2 … give the structure (see
 * htmlToCourse); the Title style is the course title and Subtitle its
 * description. Images keep their alt text. Uses mammoth, which reads the
 * document's semantic structure rather than its visual formatting.
 */
export async function docxToCourse(data: Uint8Array, opts: { fileName?: string } = {}): Promise<ImportResult> {
  const r = new Report();
  const media = new Map<string, ImportMedia>();
  let n = 0;
  const buffer = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  let result: Awaited<ReturnType<typeof mammoth.convertToHtml>>;
  try {
    result = await mammoth.convertToHtml(
      { buffer },
      {
        styleMap: STYLE_MAP,
        externalFileAccess: false,
        convertImage: mammoth.images.imgElement(async (img) => {
          const key = `docx-${++n}`;
          const ext = img.contentType.split("/")[1]?.replace("jpeg", "jpg").replace(/\+.*/, "") ?? "bin";
          media.set(key, { data: new Uint8Array(await img.readAsBuffer()), type: img.contentType, name: `image-${n}.${ext}` });
          return { src: `media:${key}` };
        }),
      },
    );
  } catch (e) {
    throw new Error(`That doesn't look like a Word document (.docx): ${(e as Error).message}`);
  }
  // Word's "Caption" paragraph right after an image becomes the image's caption.
  const html = result.value.replace(/<p><img([^>]*)><\/p><p class="cf-caption">([\s\S]*?)<\/p>/g, (_m, attrs: string, cap: string) => `<figure><img${attrs}><figcaption>${cap}</figcaption></figure>`).replace(/ class="cf-caption"/g, "");
  for (const m of result.messages) if (/unrecognized (paragraph|run) style/i.test(m.message) === false && m.type === "warning" && /image|embedded|chart|equation|object/i.test(m.message)) r.skip("Word content", m.message);
  if (/<(?:w:)?(?:chart|oMath)/.test(html)) r.skip("charts and equations", "Not imported");
  const { course } = htmlToCourse(html, { fileName: opts.fileName, report: r });
  if (media.size && [...media.values()].some((m) => /emf|wmf/.test(m.type))) r.note("Some pictures are Windows metafiles (EMF/WMF), which browsers can't show. Replace them with PNG or JPEG.");
  return { course, report: r.done("docx"), media };
}
