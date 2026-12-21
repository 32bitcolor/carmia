/** The fidelity check's rules (real exports run through scripts/rise-fidelity.ts). */
import { describe, expect, it } from "vitest";
import { fidelity, fidelityMarkdown, texts } from "./fidelity.ts";
import type { RiseData } from "./rise.ts";
import rise from "./fixtures/synthetic-rise.json";

describe("Rise import fidelity", () => {
  it("an image imported under its storage key or its export name counts as kept", () => {
    const data = rise as unknown as RiseData;
    const lesson = data.course.lessons.find((l) => (l as { items?: unknown[] }).items?.length)!;
    const block = { id: "x", type: "image", family: "image", variant: "full", items: [{ id: "i", media: { image: { key: "rise/x/photo.jpg", src: "photo.jpg" } } }] };
    const rows = fidelity({ course: { ...data.course, lessons: [{ ...lesson, items: [block] } as never] } });
    expect(rows[0]).toMatchObject({ media: 1, lostMedia: [] });
  });

  it("counts paragraphs, not settings or storage keys", () => {
    expect(texts({ settings: { audioPosition: "bottom", lineCurve: "linear" }, items: [{ description: "<p><b>Title</b></p><p>Body &amp; more</p>", key: "content-pass/uploads/a/b.jpg", name: "<p>- Ann</p>" }] })).toEqual(["Title", "Body & more", "Ann"]);
  });

  it("flags a lost paragraph", () => {
    const data = rise as unknown as RiseData;
    const lesson = data.course.lessons.find((l) => (l as { items?: unknown[] }).items?.length)!;
    const block = { id: "x", type: "text", family: "text", variant: "paragraph", items: [{ id: "i", paragraph: "<p>Kept</p>", secret: "<p>Nowhere in Carmia</p>" }] };
    const rows = fidelity({ course: { ...data.course, lessons: [{ ...lesson, items: [block] } as never] } });
    expect(rows[0]!.lostText).toEqual(["Nowhere in Carmia"]);
    expect(fidelityMarkdown("t", rows)).toContain("0 imported with nothing lost");
  });

  it("a locked continue keeps Rise's own message; an unlocked one's hidden hint isn't text", () => {
    const data = rise as unknown as RiseData;
    const lesson = data.course.lessons.find((l) => (l as { items?: unknown[] }).items?.length)!;
    const cont = (type: string) => ({ id: "c", type: "divider", family: "continue", variant: "continue", items: [{ id: "i", type, title: "CONTINUE", completeHint: "Finish the tabs first." }] });
    const [locked] = fidelity({ course: { ...data.course, lessons: [{ ...lesson, items: [cont("completeAbove")] } as never] } });
    expect(locked).toMatchObject({ texts: 1, lostText: [] });
    const [open] = fidelity({ course: { ...data.course, lessons: [{ ...lesson, items: [cont("")] } as never] } });
    // (An all-caps single word like Rise's "CONTINUE" reads as a setting value, so only the hint is counted.)
    expect(open).toMatchObject({ texts: 0, lostText: [] });
  });
});
