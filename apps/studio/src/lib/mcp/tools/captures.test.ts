/** Capture tools name the courses the person can open; the rest are only counted. */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeAll, expect, it, vi } from "vitest";

const mine = { id: "mine", title: "My course" };
const theirs = { id: "theirs", title: "Someone else's plans" };
vi.mock("server-only", () => ({}));
vi.mock("../../db", () => {
  const prisma = { webCapture: { findUnique: async () => ({ id: "cap", name: "Users", version: 2, collectionId: "col", draftBase: null, draftOps: null }) } };
  return { prisma, rootPrisma: prisma };
});
vi.mock(import("../../access"), async (original) => ({ ...(await original()), accessibleCourses: async () => new Map([["mine", "edit" as const]]) }));
vi.mock("../../capture-course-updates", () => ({
  captureCourseStatus: async () => ({ version: 2, courses: [mine, theirs], outdated: [{ key: "a", name: "A", version: 1, courses: [{ ...mine, places: 1 }, { ...theirs, places: 2 }] }, { key: "b", name: "B", version: 1, courses: [{ ...theirs, places: 1 }] }] }),
  updateCaptureCourses: async () => ({ version: 2, images: 1, courses: [{ ...mine, places: 1 }], skipped: [theirs] }),
}));
vi.mock("../../capture-report", () => ({
  screensReport: async () => [100, 40, 10].map((days, i) => ({ id: `s${i}`, name: `Screen ${i}`, position: i + 1, collection: { id: "col", name: "App" }, url: "https://app.example.com", version: 2, takenAt: "", days, waiting: false, courses: i ? [] : [mine, theirs], behind: i ? 0 : 1, livePackages: 0 })),
}));

let client: Client;
beforeAll(async () => {
  const { buildMcpServer } = await import("../server");
  const server = buildMcpServer({ user: { id: "u", name: "Dana", email: "d@example.com", role: "EDITOR", orgId: "o" }, agent: "Test", tokenId: "t" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  client = new Client({ name: "test", version: "1" });
  await client.connect(b);
});
const call = async (name: string, args: Record<string, unknown>) => {
  const text = ((await client.callTool({ name, arguments: args })).content as { text: string }[])[0]!.text;
  expect(text).not.toContain(theirs.title);
  return JSON.parse(text.slice(text.indexOf("{")));
};

it("get_capture_courses and update_capture_courses", async () => {
  expect(await call("get_capture_courses", { capture_id: "cap" })).toEqual({ version: 2, outdated: [{ key: "a", name: "A", version: 1, courses: [{ ...mine, places: 1 }] }], courses: [mine], other_courses: 1 });
  expect(await call("update_capture_courses", { capture_id: "cap" })).toMatchObject({ courses: [{ id: "mine" }], skipped: [], other_skipped: 1 });
});

it("list_screens_by_age filters and pages", async () => {
  const first = await call("list_screens_by_age", { older_than_days: 30, limit: 1 });
  expect(first).toMatchObject({ total: 2, next_offset: 1, screens: [{ capture_id: "s0", days_since_taken: 100, courses: [mine], other_courses: 1, courses_showing_older_version: 1 }] });
  expect((await call("list_screens_by_age", { older_than_days: 30, limit: 1, offset: 1 })).screens).toHaveLength(1);
  expect((await call("list_screens_by_age", { behind_only: true })).total).toBe(1);
});
