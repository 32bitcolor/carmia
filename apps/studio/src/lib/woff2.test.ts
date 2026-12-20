import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { withWoff2 } = await import("./woff2");
const { fontFormat, fontInfo } = await import("./font-file");

const lato = "/usr/share/fonts/lato-fonts/Lato-Bold.ttf";
describe("WOFF2 converter", () => {
  it.skipIf(!existsSync(lato))("compresses on a worker thread and decompresses back, several files in turn", async () => {
    const cwd = process.cwd();
    // The worker finds wawoff2 from the studio's folder (where the server runs).
    process.chdir(join(import.meta.dirname, "../.."));
    try {
      const buf = new Uint8Array(readFileSync(lato));
      const [a, b] = await withWoff2(async (run) => [await run("compress", buf), await run("compress", buf)]);
      expect(fontFormat(a!)).toBe("woff2");
      expect(b!.length).toBe(a!.length);
      const back = await withWoff2((run) => run("decompress", a!));
      expect(fontInfo(back)).toMatchObject({ family: "Lato", weight: "700" });
    } finally {
      process.chdir(cwd);
    }
  }, 30_000);
  it("a broken file is refused, not crashed on", async () => {
    await expect(withWoff2((run) => run("decompress", new TextEncoder().encode("wOF2 nonsense")))).rejects.toThrow();
  });
});
