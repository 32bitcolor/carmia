/** The tool list as an app gets it: nothing assistants rely on goes missing, and every tool says what it does. */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { annotatedNames } from "./annotations";
import { DESIGN_GUIDANCE, SERVER_INSTRUCTIONS } from "./guidance";
import published from "./published-tools.json";

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ prisma: {}, rootPrisma: {} }));

type Tool = Awaited<ReturnType<Client["listTools"]>>["tools"][number];
let tools: Tool[] = [];
beforeAll(async () => {
  const { buildMcpServer } = await import("./server");
  const server = buildMcpServer({ user: { id: "u", name: "Dana", email: "dana@example.com", role: "EDITOR", orgId: "o" }, agent: "Test", tokenId: "t" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  tools = (await client.listTools()).tools;
});
const named = (n: string) => tools.find((t) => t.name === n)!;

describe("the MCP tool list", () => {
  it("keeps every tool and input assistants already use, and asks for nothing new", () => {
    // Adding is fine (then add it to published-tools.json too): renaming or removing breaks people's assistants.
    for (const [name, inputs] of Object.entries(published)) {
      const t = named(name);
      expect(t, name).toBeDefined();
      const has = Object.keys(t.inputSchema.properties ?? {});
      const asked = inputs.split(" ").filter(Boolean);
      expect(asked.map((i) => i.replace("*", "")).filter((i) => !has.includes(i)), `${name}: inputs gone`).toEqual([]);
      expect((t.inputSchema.required ?? []).filter((i) => !asked.includes(`${i}*`)), `${name}: newly required`).toEqual([]);
    }
    expect(tools.map((t) => t.name).filter((n) => !(n in published)), "add new tools to published-tools.json").toEqual([]);
  });

  it("every tool has a title and says what it does; what deletes says so", () => {
    for (const t of tools) {
      expect(t.title, t.name).toBeTruthy();
      expect(t.description!.length, t.name).toBeGreaterThan(15);
      expect(t.annotations?.readOnlyHint && t.annotations.destructiveHint, t.name).toBeFalsy();
      if (/^(delete|revoke|turn_off|discard|cancel)_/.test(t.name)) expect(t.annotations?.destructiveHint, t.name).toBe(true);
      if (/^(list|get|find|view|search)_/.test(t.name) && t.name !== "find_replace") expect(t.annotations?.readOnlyHint, t.name).toBe(true);
    }
    expect([...annotatedNames()].filter((n) => !named(n))).toEqual([]);
  });

  it("tools that delete for good ask for the thing's name, or tell the assistant to check with the person", () => {
    for (const t of tools.filter((t) => /^(delete|revoke|turn_off)_/.test(t.name) && !/_(block|lesson)$/.test(t.name))) expect(/confirm/i.test(t.description + JSON.stringify(t.inputSchema)), t.name).toBe(true);
  });

  it("stays small enough: every app loads all of it before the first question", () => {
    const size = tools.reduce((n, t) => n + JSON.stringify([t.name, t.description, t.inputSchema]).length, 0);
    expect(size).toBeLessThan(142_000);
  });

  it("only names tools that exist, in the guidance and in descriptions", () => {
    const text = [SERVER_INSTRUCTIONS, DESIGN_GUIDANCE, ...tools.map((t) => t.description)].join("\n");
    const verbs = new Set(tools.map((t) => t.name.split("_")[0]));
    const said = [...text.matchAll(/\b([a-z]+(?:_[a-z]+)+)\b/g)].map((m) => m[1]!).filter((w) => verbs.has(w.split("_")[0]!));
    const inputs = new Set(tools.flatMap((t) => [...JSON.stringify(t.inputSchema).matchAll(/"([a-z_]+)":/g)].map((m) => m[1]!)));
    // Not tools: an action of manage_slides, and links in the capture tools' answers.
    const other = new Set(["set_notes", "capture_link", "recapture_link", "recapture_all_link"]);
    expect([...new Set(said)].filter((w) => !named(w) && !inputs.has(w) && !other.has(w))).toEqual([]);
  });
});

it("a list with more to come is still only its data first, for scripts that read it", async () => {
  const { okList, page } = await import("./shared");
  const p = page([1, 2, 3], 0, 2);
  const { content } = okList(p.items, p.note);
  expect(JSON.parse((content[0] as { text: string }).text)).toEqual([1, 2]);
  expect((content[1] as { text: string }).text).toContain("pass offset 2 for more");
  expect(okList([1]).content).toHaveLength(1);
});
