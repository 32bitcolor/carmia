import type { CourseInput } from "@carmia/schema";
import { describe, expect, it } from "vitest";
import golden from "../../../examples/golden/the-art-of-feedback.json";
import { Y, createDocState, findBlock, readCourse, reconcileDoc, root, setBlockField } from "./index.ts";

/** Two peers (a server and a co-editor's browser) kept in sync by exchanging updates, as Hocuspocus does. */
function peers(input: CourseInput) {
  const server = new Y.Doc();
  const editor = new Y.Doc();
  Y.applyUpdate(server, createDocState(input));
  Y.applyUpdate(editor, Y.encodeStateAsUpdate(server));
  const sync = () => {
    const toEditor = Y.encodeStateAsUpdate(server, Y.encodeStateVector(editor));
    const toServer = Y.encodeStateAsUpdate(editor, Y.encodeStateVector(server));
    Y.applyUpdate(editor, toEditor);
    Y.applyUpdate(server, toServer);
  };
  return { server, editor, sync };
}

const base: CourseInput = {
  id: "c1",
  title: "Safety",
  lessons: [
    {
      id: "l1",
      title: "One",
      blocks: [
        { id: "b1", type: "text", variant: "paragraph", content: { body: "<p>Hello</p>" } },
        { id: "b2", type: "text", variant: "paragraph", content: { body: "<p>World</p>" } },
      ],
    },
    { id: "l2", title: "Two", blocks: [{ id: "b3", type: "text", variant: "paragraph", content: { body: "<p>Three</p>" } }] },
  ],
} as CourseInput;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
type L = { id: string; title: string; blocks: { id: string; content: { body: string } }[] }[];

describe("reconcileDoc", () => {
  it("writes only what changed, in one transaction, keeping unchanged lessons and blocks as the same objects", () => {
    const { server } = peers(base);
    const b2 = findBlock(server, "b2").block;
    const l2 = (root(server).get("lessons") as Y.Array<Y.Map<unknown>>).get(1);
    let transactions = 0;
    server.on("afterTransaction", () => transactions++);
    const next = clone(base) as CourseInput & { lessons: L };
    next.title = "Sicherheit";
    next.lessons[0]!.blocks[0]!.content.body = "<p>Hallo</p>";
    expect(reconcileDoc(server, next)).toBe("diff");
    expect(transactions).toBe(1);
    expect(findBlock(server, "b2").block).toBe(b2);
    expect((root(server).get("lessons") as Y.Array<Y.Map<unknown>>).get(1)).toBe(l2);
    const c = readCourse(server);
    expect(c.title).toBe("Sicherheit");
    expect((c.lessons[0]!.blocks[0] as { content: { body: string } }).content.body).toBe("<p>Hallo</p>");
  });

  it("keeps a co-editor's concurrent edit to a field the import doesn't change", () => {
    const { server, editor, sync } = peers(base);
    // The co-editor types in block b2 while the server applies a translation that changes b1.
    setBlockField(editor, "b2", ["content", "body"], "<p>World, edited</p>");
    const next = clone(base) as CourseInput & { lessons: L };
    next.lessons[0]!.blocks[0]!.content.body = "<p>Hallo</p>";
    reconcileDoc(server, next);
    sync();
    for (const d of [server, editor]) {
      const blocks = readCourse(d).lessons[0]!.blocks as unknown as { content: { body: string } }[];
      expect(blocks.map((b) => b.content.body)).toEqual(["<p>Hallo</p>", "<p>World, edited</p>"]);
    }
  });

  it("a full replacement (initDoc) would have lost that edit, which is what this replaces", async () => {
    const { initDoc } = await import("./index.ts");
    const { server, editor, sync } = peers(base);
    setBlockField(editor, "b2", ["content", "body"], "<p>World, edited</p>");
    initDoc(server, base);
    sync();
    const blocks = readCourse(editor).lessons[0]!.blocks as unknown as { content: { body: string } }[];
    expect(blocks[1]!.content.body).toBe("<p>World</p>");
  });

  it("adds, removes and reorders lessons and blocks (a snapshot restore), and both peers agree", () => {
    const { server, editor, sync } = peers(base);
    const next = clone(base) as CourseInput & { lessons: L };
    next.lessons.reverse();
    next.lessons[1]!.blocks = [next.lessons[1]!.blocks[1]!, { id: "b9", type: "text", variant: "paragraph", content: { body: "<p>New</p>" } } as never];
    next.lessons.push({ id: "l3", title: "Three", blocks: [] });
    expect(reconcileDoc(server, next)).toBe("diff");
    sync();
    const want = readCourse(server);
    expect(want.lessons.map((l) => l.id)).toEqual(["l2", "l1", "l3"]);
    expect(want.lessons[1]!.blocks.map((b) => b.id)).toEqual(["b2", "b9"]);
    expect(readCourse(editor)).toEqual(want);
  });

  it("round-trips the golden course to another course and back exactly", () => {
    const { server, editor, sync } = peers(base);
    reconcileDoc(server, { ...(golden as CourseInput), id: "c1" });
    sync();
    expect(readCourse(editor)).toEqual(readCourse(server));
    expect(readCourse(server).title).toBe((golden as CourseInput).title);
    reconcileDoc(server, base);
    sync();
    expect(readCourse(editor)).toEqual(readCourse(createDoc(base)));
  });

  it("makes no change at all when nothing differs", () => {
    const { server } = peers(base);
    const before = Y.encodeStateVector(server);
    reconcileDoc(server, base);
    expect(Y.encodeStateVector(server)).toEqual(before);
  });
});

function createDoc(input: CourseInput) {
  const d = new Y.Doc();
  Y.applyUpdate(d, createDocState(input));
  return d;
}
