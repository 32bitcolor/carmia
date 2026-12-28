import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { importedImage } from "./assets";

vi.mock("server-only", () => ({}));

/** A GIF of `frames` frames, built by repeating the one frame sharp writes. */
async function gif(width: number, height: number, frames: number): Promise<Buffer> {
  const one = await sharp({ create: { width, height, channels: 3, background: "#41c8c3" } }).gif().toBuffer();
  const table = one[10]! & 0x80 ? 3 * 2 ** ((one[10]! & 7) + 1) : 0;
  const head = one.subarray(0, 13 + table);
  const frame = one.subarray(13 + table, one.length - 1);
  return Buffer.concat([head, ...Array.from({ length: frames }, () => frame), Buffer.from([0x3b])]);
}

describe("pictures from imported courses", () => {
  it("are stored as WebP, animations included", async () => {
    const frames = await Promise.all(["#c00000", "#00c000", "#0000c0"].map((background) => sharp({ create: { width: 40, height: 30, channels: 3, background } }).png().toBuffer()));
    const r = await importedImage(await sharp(frames, { join: { animated: true } }).gif().toBuffer());
    expect(r).toMatchObject({ ext: "webp", mime: "image/webp", width: 40, height: 30 });
    expect((await sharp(r.data, { animated: true }).metadata()).pages).toBe(3);
  });

  it("a long screen recording is kept as it came", async () => {
    const long = await gif(1680, 1050, 160); // 282 million pixels: over the encoder's limit
    await expect(sharp(long, { animated: true }).metadata()).rejects.toThrow(/pixel limit/);
    const r = await importedImage(long);
    expect(r).toMatchObject({ ext: "gif", mime: "image/gif", width: 1680, height: 1050 });
    expect(r.data.equals(long)).toBe(true);
  });

  it("anything that isn't a picture is still refused", async () => {
    await expect(importedImage(Buffer.from("GIF89a, but not really"))).rejects.toThrow();
    await expect(importedImage((await gif(1680, 1050, 160)).subarray(0, 900))).rejects.toThrow();
  });
});
