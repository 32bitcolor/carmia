import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./mcp/server", () => ({ buildMcpServer: () => ({ _registeredTools: {} }) }));

// An article whose front matter names no known topic would be in no menu and on no page.
describe("help topics", () => {
  it("every article belongs to one, with a place of its own in it", async () => {
    const { TOPICS } = await import("./help");
    const dir = join(__dirname, "../../../../docs/help");
    const at = readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => {
      const src = readFileSync(join(dir, f), "utf8");
      return { f, section: /^section: (.*)$/m.exec(src)?.[1], order: /^order: (.*)$/m.exec(src)?.[1] };
    });
    expect(at.filter((a) => !TOPICS.some((t) => t.title === a.section)).map((a) => a.f)).toEqual([]);
    expect(new Set(at.map((a) => `${a.section} ${a.order}`)).size).toBe(at.length);
  });
});
