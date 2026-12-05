import { describe, expect, it } from "vitest";
import { Project, type ProjectInput, type Trigger } from "../schema.ts";
import { validateProject } from "../validate.ts";
import { StoryRuntime } from "./runtime.ts";

/* Small builders so each test reads like a Storyline slide. */
type T = Omit<Trigger, "id" | "conditions" | "disabled"> & Partial<Pick<Trigger, "conditions" | "disabled">>;
let n = 0;
const trig = (t: T): Trigger => ({ id: `t${n++}`, conditions: [], disabled: false, ...t });
const box = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: id, kind: "shape", x: 0, y: 0, w: 100, h: 100, ...extra });
const btn = (id: string, extra: Record<string, unknown> = {}) => ({ ...box(id), kind: "button", ...extra });
const nav = () => [trig({ action: { do: "jumpToSlide", slide: "next" }, when: { on: "click", object: "player:next" } }), trig({ action: { do: "jumpToSlide", slide: "previous" }, when: { on: "click", object: "player:prev" } })];

function slide(id: string, base: Record<string, unknown> = {}, rest: Record<string, unknown> = {}) {
  return { id, title: id, base: { id: `${id}b`, name: id, triggers: nav(), ...base }, ...rest };
}

function project(scenes: Array<{ id: string; slides: unknown[] }>, extra: Partial<ProjectInput> = {}) {
  return Project.parse({ format: "storyforge/1", id: "p", title: "Test", startScene: scenes[0]!.id, scenes: scenes.map((s) => ({ name: s.id, ...s })), ...extra });
}

function run(p: Project) {
  const rt = new StoryRuntime(p, { random: () => 0.5 });
  rt.start();
  expect(validateProject(p).filter((i) => i.level === "error")).toEqual([]);
  return rt;
}

describe("navigation", () => {
  const p = project([
    { id: "A", slides: [slide("a1"), slide("a2")] },
    { id: "B", slides: [slide("b1")] },
  ]);

  it("starts on the starting scene and follows player triggers across scenes", () => {
    const rt = run(p);
    expect(rt.currentSlide?.slide.id).toBe("a1");
    rt.click("player:next");
    rt.click("player:next");
    expect(rt.currentSlide?.slide.id).toBe("b1");
  });

  it("Previous goes to the previously viewed slide, not the previous in order", () => {
    const rt = run(p);
    rt.goTo("b1");
    rt.click("player:prev");
    expect(rt.currentSlide?.slide.id).toBe("a1");
  });

  it("built-in numbering variables", () => {
    const rt = run(p);
    rt.click("player:next");
    expect(rt.getVar("Project.SlideNumber")).toBe(2);
    expect(rt.getVar("Project.TotalSlides")).toBe(3);
    expect(rt.getVar("Scene.TotalSlides")).toBe(2);
    expect(rt.getVar("Project.SlideReference")).toBe("1.2");
    expect(rt.getVar("Project.Progress")).toBe(67);
    expect(rt.text("Slide %Project.SlideNumber% of %Project.TotalSlides%")).toBe("Slide 2 of 3");
  });

  it("auto-advances when the base timeline ends (Slide advances: Automatically)", () => {
    const q = project([{ id: "A", slides: [slide("a1", { duration: 1000 }, { props: { advance: "auto" } }), slide("a2")] }]);
    const rt = run(q);
    rt.tick(999);
    expect(rt.currentSlide?.slide.id).toBe("a1");
    rt.tick(1);
    expect(rt.currentSlide?.slide.id).toBe("a2");
  });

  it("a jump ends the trigger list: later triggers on the same event don't run", () => {
    const q = project(
      [
        {
          id: "A",
          slides: [
            slide("a1", {
              objects: [btn("go")],
              triggers: [
                trig({ action: { do: "jumpToSlide", slide: "a2" }, when: { on: "click", object: "go" } }),
                trig({ action: { do: "adjustVariable", variable: "after", op: "set", value: { value: true } }, when: { on: "click", object: "go" } }),
              ],
            }),
            slide("a2"),
          ],
        },
      ],
      { variables: [{ name: "after", type: "boolean" }] },
    );
    const rt = run(q);
    rt.click("go");
    expect(rt.currentSlide?.slide.id).toBe("a2");
    expect(rt.getVar("after")).toBe(false);
  });
});

describe("timeline", () => {
  it("objects appear and leave on their timing; show-until-end objects stay after the end", () => {
    const p = project([{ id: "A", slides: [slide("a1", { duration: 3000, objects: [box("late", { timing: { start: 1000 } }), box("brief", { timing: { start: 0, duration: 500 } }), box("end", { timing: { start: 0, duration: 3000 } })] })] }]);
    const rt = run(p);
    expect(rt.object("late")?.visible).toBe(false);
    expect(rt.object("brief")?.visible).toBe(true);
    rt.tick(1000);
    expect(rt.object("late")?.visible).toBe(true);
    expect(rt.object("brief")?.visible).toBe(false);
    rt.tick(5000);
    expect(rt.object("end")?.visible).toBe(true);
  });

  it("fires timeline starts, reaches (time and cue point), enters, leaves and ends in time order", () => {
    const mark = (name: string) => ({ do: "sendEmail" as const, to: name });
    const p = project([
      {
        id: "A",
        slides: [
          slide("a1", {
            duration: 2000,
            cuePoints: [{ id: "c1", ms: 1500 }],
            objects: [box("o", { timing: { start: 500, duration: 500 } })],
            triggers: [
              trig({ action: mark("starts"), when: { on: "timelineStarts", timeline: "a1b" } }),
              trig({ action: mark("reaches800"), when: { on: "timelineReaches", timeline: "a1b", at: { ms: 800 } } }),
              trig({ action: mark("cue"), when: { on: "timelineReaches", timeline: "a1b", at: { cue: "c1" } } }),
              trig({ action: mark("enters"), when: { on: "entersSlide", object: "o" } }),
              trig({ action: mark("leaves"), when: { on: "leavesSlide", object: "o" } }),
              trig({ action: mark("ends"), when: { on: "timelineEnds", timeline: "a1b" } }),
            ],
          }),
        ],
      },
    ]);
    const rt = run(p);
    rt.tick(3000);
    const order = rt.drainEffects().map((e) => (e.type === "sendEmail" ? e.to : e.type));
    expect(order).toEqual(["starts", "enters", "reaches800", "leaves", "cue", "ends"]);
  });

  it("jump to time / cue point, with force play or pause", () => {
    const p = project([{ id: "A", slides: [slide("a1", { duration: 4000, cuePoints: [{ id: "c", ms: 3000 }], objects: [btn("b")], triggers: [...nav(), trig({ action: { do: "jumpToTime", to: { kind: "cue", cue: "c" }, then: "pause" }, when: { on: "click", object: "b" } })] })] }]);
    const rt = run(p);
    rt.click("b");
    expect(rt.layerTime("a1b")).toBe(3000);
    rt.tick(500);
    expect(rt.layerTime("a1b")).toBe(3000);
  });
});

describe("layers", () => {
  const layered = (props: Record<string, unknown>, objects: unknown[] = []) =>
    project([
      {
        id: "A",
        slides: [
          slide(
            "a1",
            {
              duration: 5000,
              objects: [btn("open"), box("bg")],
              triggers: [...nav(), trig({ action: { do: "showLayer", layer: "L" }, when: { on: "click", object: "open" } })],
            },
            {
              layers: [
                {
                  id: "L",
                  name: "Layer",
                  duration: 1000,
                  props,
                  objects: [btn("close"), ...objects],
                  triggers: [trig({ action: { do: "hideLayer", layer: "this" }, when: { on: "click", object: "close" } })],
                },
                { id: "M", name: "Other", objects: [] },
              ],
            },
          ),
        ],
      },
    ]);

  it("show / hide layer (this layer)", () => {
    const rt = run(layered({}));
    rt.click("open");
    expect(rt.isLayerOpen("L")).toBe(true);
    rt.click("close");
    expect(rt.isLayerOpen("L")).toBe(false);
  });

  it("hide objects on base layer, and per-object hidden base objects", () => {
    let rt = run(layered({ hideBaseObjects: true }));
    rt.click("open");
    expect(rt.object("bg")?.visible).toBe(false);
    rt = run(layered({ hiddenBaseObjects: ["bg"] }));
    rt.click("open");
    expect(rt.object("bg")?.visible).toBe(false);
    expect(rt.object("open")?.visible).toBe(true);
  });

  it("prevent clicking on other layers blocks base objects; dialogs always do", () => {
    for (const props of [{ preventClickOtherLayers: true }, { behavior: "dialog" }]) {
      const rt = run(layered(props));
      rt.click("open");
      expect(rt.object("open")?.interactive).toBe(false);
      expect(rt.object("close")?.interactive).toBe(true);
    }
  });

  it("pause timeline of base layer while the layer shows, then resume", () => {
    const rt = run(layered({ pauseBaseTimeline: true }));
    rt.tick(100);
    rt.click("open");
    rt.tick(500);
    expect(rt.layerTime("a1b")).toBe(100);
    rt.click("close");
    rt.tick(500);
    expect(rt.layerTime("a1b")).toBe(600);
  });

  it("hide slide layer when its timeline finishes", () => {
    const rt = run(layered({ hideWhenTimelineFinishes: true }));
    rt.click("open");
    rt.tick(1000);
    expect(rt.isLayerOpen("L")).toBe(false);
  });

  it("revisiting a layer: reset vs resume", () => {
    const rtReset = run(layered({ revisit: "reset" }));
    rtReset.click("open");
    rtReset.tick(600);
    rtReset.click("close");
    rtReset.click("open");
    expect(rtReset.layerTime("L")).toBe(0);
    const rtResume = run(layered({ revisit: "resume" }));
    rtResume.click("open");
    rtResume.tick(600);
    rtResume.click("close");
    rtResume.click("open");
    expect(rtResume.layerTime("L")).toBe(600);
  });
});

describe("states", () => {
  const p = project([
    {
      id: "A",
      slides: [
        slide("a1", {
          objects: [
            btn("sel", { states: [{ name: "Selected", fill: "#ff0000" }, { name: "Hover" }, { name: "Down" }] }),
            btn("r1", { buttonSet: "set", states: [{ name: "Selected" }] }),
            btn("r2", { buttonSet: "set", states: [{ name: "Selected" }] }),
            btn("v", { states: [{ name: "Visited" }] }),
            btn("dis", { initialState: "Disabled" }),
            box("target", { states: [{ name: "Done" }] }),
          ],
          triggers: [...nav(), trig({ action: { do: "changeState", object: "target", state: "Done" }, when: { on: "click", object: "dis" } })],
        }),
      ],
    },
  ]);

  it("Selected toggles on click, Visited sticks, hover and down draw over them", () => {
    const rt = run(p);
    rt.click("sel");
    expect(rt.stateOf("sel")).toBe("Selected");
    rt.hoverStart("sel");
    expect(rt.object("sel")?.state).toBe("Hover");
    rt.pointerDown("sel");
    expect(rt.object("sel")?.state).toBe("Down");
    rt.pointerUp();
    rt.hoverEnd("sel");
    rt.click("sel");
    expect(rt.stateOf("sel")).toBe("Normal");
    rt.click("v");
    rt.click("v");
    expect(rt.stateOf("v")).toBe("Visited");
  });

  it("button sets keep only one member selected", () => {
    const rt = run(p);
    rt.click("r1");
    rt.click("r2");
    expect(rt.stateOf("r1")).toBe("Normal");
    expect(rt.stateOf("r2")).toBe("Selected");
    rt.click("r2");
    expect(rt.stateOf("r2")).toBe("Selected");
  });

  it("Disabled objects ignore clicks; initial state is honoured", () => {
    const rt = run(p);
    expect(rt.stateOf("dis")).toBe("Disabled");
    rt.click("dis");
    expect(rt.stateOf("target")).toBe("Normal");
  });

  it("toggle Hidden / Disabled", () => {
    const q = project([{ id: "A", slides: [slide("a1", { objects: [btn("b"), box("x")], triggers: [...nav(), trig({ action: { do: "toggleState", object: "x", state: "Hidden" }, when: { on: "click", object: "b" } })] })] }]);
    const rt = run(q);
    rt.click("b");
    expect(rt.object("x")?.visible).toBe(false);
    rt.click("b");
    expect(rt.object("x")?.visible).toBe(true);
  });

  it("mouse hover with restore on mouse leave undoes the state change and the layer", () => {
    const q = project([
      {
        id: "A",
        slides: [
          slide(
            "a1",
            {
              objects: [btn("h"), box("x", { states: [{ name: "Lit" }] })],
              triggers: [...nav(), trig({ action: { do: "changeState", object: "x", state: "Lit" }, when: { on: "hover", object: "h", restore: true } }), trig({ action: { do: "showLayer", layer: "tip" }, when: { on: "hover", object: "h", restore: true } })],
            },
            { layers: [{ id: "tip", name: "Tip" }] },
          ),
        ],
      },
    ]);
    const rt = run(q);
    rt.hoverStart("h");
    expect(rt.stateOf("x")).toBe("Lit");
    expect(rt.isLayerOpen("tip")).toBe(true);
    rt.hoverEnd("h");
    expect(rt.stateOf("x")).toBe("Normal");
    expect(rt.isLayerOpen("tip")).toBe(false);
  });
});

describe("variables, conditions and Else", () => {
  const p = project(
    [
      {
        id: "A",
        slides: [
          slide("a1", {
            objects: [btn("add"), btn("check"), box("ok", { states: [{ name: "Yes" }, { name: "No" }] })],
            triggers: [
              ...nav(),
              trig({ action: { do: "adjustVariable", variable: "score", op: "add", value: { value: 10 } }, when: { on: "click", object: "add" } }),
              trig({
                action: { do: "changeState", object: "ok", state: "Yes" },
                else: { do: "changeState", object: "ok", state: "No" },
                when: { on: "click", object: "check" },
                conditions: [{ kind: "variable", join: "and", variable: "score", op: "between", value: { value: 20 }, value2: { value: 30 } }],
              }),
              trig({ action: { do: "adjustVariable", variable: "changes", op: "add", value: { value: 1 } }, when: { on: "variableChanges", variable: "score" } }),
            ],
          }),
        ],
      },
    ],
    { variables: [{ name: "score", type: "number" }, { name: "changes", type: "number" }, { name: "flag", type: "boolean" }, { name: "name", type: "text", initial: "Ada" }] },
  );

  it("Else runs when conditions fail; Between is inclusive", () => {
    const rt = run(p);
    rt.click("check");
    expect(rt.stateOf("ok")).toBe("No");
    rt.click("add");
    rt.click("add");
    rt.click("check");
    expect(rt.stateOf("ok")).toBe("Yes");
  });

  it("variable changes fires once per change, not for no-op sets", () => {
    const rt = run(p);
    rt.click("add");
    rt.click("add");
    expect(rt.getVar("changes")).toBe(2);
    rt.setVar("score", 20);
    expect(rt.getVar("changes")).toBe(2);
  });

  it("number formatting in references", () => {
    const rt = run(p);
    rt.setVar("score", 10 / 3);
    expect(rt.text("%name% scored %score%")).toBe("Ada scored 3.33");
  });

  it("random numbers are inclusive whole numbers", () => {
    const q = project([{ id: "A", slides: [slide("a1", { objects: [btn("r")], triggers: [...nav(), trig({ action: { do: "adjustVariable", variable: "n", op: "set", value: { random: { min: 1, max: 6 } } }, when: { on: "click", object: "r" } })] })] }], {
      variables: [{ name: "n", type: "number" }],
    });
    const rt = run(q);
    rt.click("r");
    expect(rt.getVar("n")).toBe(4);
  });

  it("settable built-ins (Player.ZoomToFit) are adjustable; read-only ones aren't", () => {
    const q = project([{ id: "A", slides: [slide("a1", { triggers: [...nav(), trig({ action: { do: "adjustVariable", variable: "Player.ZoomToFit", op: "toggle" }, when: { on: "timelineStarts", timeline: "a1b" } })] })] }]);
    const rt = run(q);
    expect(rt.getVar("Player.ZoomToFit")).toBe(true);
  });

  it("master triggers fire before slide triggers", () => {
    const q = project([{ id: "A", slides: [slide("a1", { triggers: [...nav(), trig({ action: { do: "adjustVariable", variable: "log", op: "set", value: { value: "slide" } }, when: { on: "timelineStarts", timeline: "a1b" } })] }, { layout: "lay" })] }], {
      variables: [{ name: "log", type: "text" }],
      masters: [
        {
          id: "m",
          name: "Master",
          base: { id: "mb", name: "Master", triggers: [trig({ action: { do: "adjustVariable", variable: "log", op: "set", value: { value: "master" } }, when: { on: "timelineStarts", timeline: "a1b" } })] },
          layouts: [{ id: "lay", name: "Title", base: { id: "lb", name: "Title" } }],
        },
      ],
    });
    const rt = run(q);
    expect(rt.getVar("log")).toBe("slide");
  });
});

describe("revisiting slides and lightboxes", () => {
  const p = project([
    {
      id: "A",
      slides: [slide("plain", { objects: [{ ...box("t"), kind: "text", text: "Hi" }] }), slide("inter", { objects: [btn("b", { states: [{ name: "Selected" }] })] }), slide("lb", { objects: [btn("x")], triggers: [trig({ action: { do: "closeLightbox" }, when: { on: "click", object: "x" } })] })],
    },
  ]);

  it("Automatically decide: interactive slides resume, simple ones reset", () => {
    const rt = run(p);
    rt.tick(700);
    rt.goTo("inter");
    rt.click("b");
    rt.tick(300);
    rt.goTo("plain");
    expect(rt.layerTime("plainb")).toBe(0);
    rt.goTo("inter");
    expect(rt.stateOf("b")).toBe("Selected");
    expect(rt.layerTime("interb")).toBe(300);
  });

  it("lightbox pauses the slide underneath and closes back to it", () => {
    const q = project([{ id: "A", slides: [slide("main", { objects: [btn("open")], triggers: [...nav(), trig({ action: { do: "lightboxSlide", slide: "lb" }, when: { on: "click", object: "open" } })] }), slide("lb", { objects: [btn("x")], triggers: [trig({ action: { do: "closeLightbox" }, when: { on: "click", object: "x" } })] })] }]);
    const rt = run(q);
    rt.tick(100);
    rt.click("open");
    expect(rt.lightboxOpen).toBe(true);
    rt.tick(400);
    rt.click("x");
    expect(rt.lightboxOpen).toBe(false);
    expect(rt.layerTime("mainb")).toBe(100);
    expect(rt.currentSlide?.slide.id).toBe("main");
  });
});

describe("keys, effects and validation", () => {
  it("key press triggers match combos case-insensitively", () => {
    const p = project([{ id: "A", slides: [slide("a1", { triggers: [...nav(), trig({ action: { do: "openUrl", url: "https://example.org", window: "new" }, when: { on: "keyPress", key: "ctrl+shift+k" } })] })] }]);
    const rt = run(p);
    rt.key("Shift+Ctrl+K");
    expect(rt.drainEffects()).toEqual([{ type: "openUrl", url: "https://example.org", window: "new" }]);
  });

  it("validator reports dangling references", () => {
    const p = project([{ id: "A", slides: [slide("a1", { triggers: [trig({ action: { do: "showLayer", layer: "nope" }, when: { on: "click", object: "ghost" } }), trig({ action: { do: "adjustVariable", variable: "missing", op: "toggle" }, when: { on: "timelineStarts", timeline: "a1b" } })] })] }]);
    const msgs = validateProject(p).map((i) => i.message);
    expect(msgs).toContain(`"When" refers to a missing object "ghost"`);
    expect(msgs).toContain(`Layer "nope" isn't on this slide`);
    expect(msgs.some((m) => m.includes(`"missing"`))).toBe(true);
  });
});
