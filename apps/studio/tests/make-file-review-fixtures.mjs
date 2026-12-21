// Makes the files file-review.e2e.mjs uploads: two short test clips (ffmpeg), a PDF, a PNG, and a text file named .pdf.
// Usage: node tests/make-file-review-fixtures.mjs <dir>   (needs ffmpeg on PATH)
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

export async function makeFileReviewFixtures(dir) {
  mkdirSync(dir, { recursive: true });
  const clip = (name, seconds, pattern) =>
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `${pattern}=size=640x360:rate=25:duration=${seconds}`, "-pix_fmt", "yuv420p", "-c:v", "libx264", "-movflags", "+faststart", join(dir, name)]);
  clip("clip.mp4", 4, "testsrc2");
  clip("clip2.mp4", 6, "smptebars");
  await sharp({ create: { width: 800, height: 500, channels: 3, background: "#1a7a72" } }).png().toFile(join(dir, "mock.png"));
  writeFileSync(join(dir, "doc.pdf"), pdf("Carmia file review test handout"));
  writeFileSync(join(dir, "fake.pdf"), "This is plain text pretending to be a PDF.\n");
}

/** A valid one-page PDF with one line of text (byte offsets computed, so viewers open it without repair). */
function pdf(text) {
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    null,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const stream = `BT /F1 24 Tf 72 700 Td (${text.replace(/[()\\]/g, "\\$&")}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = "%PDF-1.4\n";
  const offsets = objs.map((o, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) await makeFileReviewFixtures(process.argv[2] ?? "fixtures");
