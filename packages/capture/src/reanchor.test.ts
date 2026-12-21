import { describe, expect, it } from "vitest";
import { applyOps, reanchorOps, type CaptureOp } from "./server";

/** Number every element in order, as a capture does. */
function cap(body: string): string {
  let n = 0;
  return `<!DOCTYPE html><html><head><title>App</title></head><body>${body}</body></html>`.replace(/<(?!\/|!)([a-zA-Z][\w-]*)/g, (m) => `${m} data-cf="${n++}"`);
}
const idOf = (html: string, re: RegExp) => html.match(re)![1]!;

const OLD = cap(`
<nav class="side"><a href="/users">Users</a><a href="/devices">Devices</a></nav>
<main><h1>Users</h1>
<table><tbody>
<tr class="row"><td>Jane Doe</td><td>jane@acme.example</td><td><button class="css-1x9abc2">Edit</button></td></tr>
<tr class="row"><td>John Roe</td><td>john@acme.example</td><td><button class="css-1x9abc2">Edit</button></td></tr>
</tbody></table>
<p class="note">Updated May 4, 2026</p>
<div id="promo">Try the new dashboard</div>
</main>`);

// The app changed: a banner above everything, a new nav link, hashed classes renamed, a row added, the promo gone.
const NEW = cap(`
<div class="banner">Scheduled maintenance tonight</div>
<nav class="side"><a href="/home">Home</a><a href="/users">Users</a><a href="/devices">Devices</a></nav>
<main><h1>Users</h1>
<table><tbody>
<tr class="row"><td>Ada Poe</td><td>ada@acme.example</td><td><button class="css-77qq0aa">Edit</button></td></tr>
<tr class="row"><td>Jane Doe</td><td>jane@acme.example</td><td><button class="css-77qq0aa">Edit</button></td></tr>
<tr class="row"><td>John Roe</td><td>john@acme.example</td><td><button class="css-77qq0aa">Edit</button></td></tr>
</tbody></table>
<p class="note">Updated June 9, 2026</p>
</main>`);

describe("reanchorOps", () => {
  const jane = idOf(OLD, /<td data-cf="(\d+)">Jane Doe/);
  const johnEmail = idOf(OLD, /<td data-cf="(\d+)">john@/);
  const h1 = idOf(OLD, /<h1 data-cf="(\d+)"/);
  const promo = idOf(OLD, /<div data-cf="(\d+)" id="promo"/);
  const devices = idOf(OLD, /<a data-cf="(\d+)" href="\/devices"/);
  const note = idOf(OLD, /<p data-cf="(\d+)" class="note"/);

  it("finds each edited element again, by its text and place, even after the page moved around", () => {
    const ops: CaptureOp[] = [
      { op: "REDACT", id: jane },
      { op: "BLUR", id: johnEmail, px: 6 },
      { op: "TEXT", id: h1, text: "People" },
      { op: "HIDE", id: devices, hidden: true },
    ];
    const r = reanchorOps(OLD, NEW, ops);
    expect(r.lost).toEqual([]);
    expect(r.ops.map((o) => ("id" in o ? o.id : ""))).toEqual([
      idOf(NEW, /<td data-cf="(\d+)">Jane Doe/),
      idOf(NEW, /<td data-cf="(\d+)">john@/),
      idOf(NEW, /<h1 data-cf="(\d+)"/),
      idOf(NEW, /<a data-cf="(\d+)" href="\/devices"/),
    ]);
    const out = applyOps(NEW, r.ops).html;
    expect(out).toContain(">People</h1>");
    expect(out).not.toContain("Jane Doe");
    expect(out).toContain("Ada Poe"); // the new row is untouched
  });

  it("follows an element whose text changed when its place and attributes still match", () => {
    const r = reanchorOps(OLD, NEW, [{ op: "BLUR", id: note, px: 4 }]);
    expect(r.lost).toEqual([]);
    expect(r.ops[0]).toMatchObject({ id: idOf(NEW, /<p data-cf="(\d+)" class="note"/) });
  });

  it("leaves out, and reports, edits on elements that are gone, never moving them to another element", () => {
    const r = reanchorOps(OLD, NEW, [{ op: "TEXT", id: promo, text: "Hello" }, { op: "TEXT", id: h1, text: "People" }]);
    expect(r.ops).toHaveLength(1);
    expect(r.lost).toEqual([{ index: 0, op: "TEXT", element: "div “Try the new dashboard”" }]);
  });

  it("moves ids that edits made along with their element", () => {
    const ops: CaptureOp[] = [
      { op: "DUPLICATE", id: h1, newId: `${h1}-d1` },
      { op: "TEXT", id: `${h1}-d1`, text: "Copy" },
    ];
    const r = reanchorOps(OLD, NEW, ops);
    const nh1 = idOf(NEW, /<h1 data-cf="(\d+)"/);
    expect(r.ops).toEqual([
      { op: "DUPLICATE", id: nh1, newId: `${nh1}-d1` },
      { op: "TEXT", id: `${nh1}-d1`, text: "Copy" },
    ]);
    expect(applyOps(NEW, r.ops).html).toContain(">Copy</h1>");
  });

  it("keeps edits that don't point at an element", () => {
    const r = reanchorOps(OLD, NEW, [{ op: "FIND_REPLACE", kind: "text", find: "acme", replace: "globex" }]);
    expect(r.ops).toHaveLength(1);
    expect(r.lost).toEqual([]);
  });

  it("uses each new element once", () => {
    const edits = [...OLD.matchAll(/<button data-cf="(\d+)"/g)].map((m) => ({ op: "HIDE", id: m[1]!, hidden: true }) as CaptureOp);
    const r = reanchorOps(OLD, NEW, edits);
    const ids = r.ops.map((o) => ("id" in o ? o.id : ""));
    expect(new Set(ids).size).toBe(ids.length);
    // Same text, same classes: the row around each one tells them apart (Jane's and John's, not the new Ada row).
    const rowOf = (html: string, id: string) => html.match(new RegExp(`<tr[^>]*>(?:(?!</tr>).)*?data-cf="${id}"`, "s"))![0];
    expect(ids.map((id) => /Jane|John/.exec(rowOf(NEW, id))?.[0])).toEqual(["Jane", "John"]);
  });
});
