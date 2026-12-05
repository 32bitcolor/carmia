import { z } from "zod";

/**
 * The StoryForge project model. It mirrors Storyline 360's model and names
 * (docs/research/storyline-research.md, "the spec"): a project is scenes of
 * slides; a slide is a base layer plus layers; a layer is a timeline of
 * objects with states; triggers (action / when / conditions / else) drive it.
 *
 * Times are integer milliseconds. Positions and sizes are slide pixels (the
 * stage scales to fit, like Storyline). `SPEC-U` marks behaviour the spec
 * could not verify; each is listed in docs/storyforge/VERIFY.md.
 */

export const Id = z.string().min(1).max(64);
const Ms = z.number().int().min(0).max(3_600_000);
const Name = z.string().max(200);

/** Storyline variable names: letters and numbers only (spec §5). Built-ins use dots (Project.SlideNumber). */
export const VAR_NAME = /^[A-Za-z][A-Za-z0-9]*$/;
export const VarName = z.string().regex(VAR_NAME, "letters and numbers only, starting with a letter");
/** A user variable or a built-in (dotted) name. */
const VarRef = z.string().regex(/^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)?$/);

/** A colour: #rrggbb(aa), "none", or a theme slot (spec §1 theme colours). */
export const THEME_SLOTS = ["dark1", "light1", "dark2", "light2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hyperlink", "followedHyperlink"] as const;
export const Color = z.union([z.string().regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/), z.literal("none"), z.enum(THEME_SLOTS.map((s) => `theme:${s}`) as [`theme:${(typeof THEME_SLOTS)[number]}`])]);
export type Color = z.infer<typeof Color>;

/* --------------------------------------------------------------- variables */

export const Variable = z.discriminatedUnion("type", [
  z.object({ name: VarName, type: z.literal("boolean"), initial: z.boolean().default(false) }),
  z.object({
    name: VarName,
    type: z.literal("number"),
    initial: z.number().default(0),
    /** "Random" default, re-drawn at each launch: inclusive whole numbers (spec §5). */
    random: z.object({ min: z.number().int(), max: z.number().int() }).optional(),
  }),
  z.object({ name: VarName, type: z.literal("text"), initial: z.string().max(32_767).default("") }),
]);
export type Variable = z.infer<typeof Variable>;
export type VarValue = boolean | number | string;

/* ------------------------------------------------------------------ states */

/** Built-in states fire automatically (spec §2). "Hidden" is special: never listed in the States panel. */
export const BUILTIN_STATES = ["Normal", "Hover", "Down", "Selected", "Visited", "Disabled", "Hidden", "Drag Over", "Drop Correct", "Drop Incorrect", "Review"] as const;
export type BuiltinState = (typeof BUILTIN_STATES)[number];

/** What a state may change on its object (spec §2: text, shape, colour, effects, placement, size). */
export const Look = z.object({
  x: z.number().optional(),
  y: z.number().optional(),
  w: z.number().positive().optional(),
  h: z.number().positive().optional(),
  rotation: z.number().optional(),
  fill: Color.optional(),
  stroke: Color.optional(),
  strokeWidth: z.number().min(0).max(100).optional(),
  radius: z.number().min(0).optional(),
  opacity: z.number().min(0).max(100).optional(),
  text: z.string().max(32_767).optional(),
  textColor: Color.optional(),
  src: z.string().optional(),
});
export type Look = z.infer<typeof Look>;

export const ObjState = Look.extend({ name: Name.min(1) });
export type ObjState = z.infer<typeof ObjState>;

/* ----------------------------------------------------------------- objects */

export const Timing = z.object({
  start: Ms.default(0),
  /** null = "Show Until End" of the layer's timeline. */
  duration: Ms.nullable().default(null),
  /** "Show Always": visible whatever the playhead (SPEC-U §2: exact semantics). */
  showAlways: z.boolean().default(false),
});
export type Timing = z.infer<typeof Timing>;

export const SHAPES = ["rect", "roundRect", "ellipse", "triangle", "rightArrow", "line"] as const;
export const OBJECT_KINDS = ["shape", "text", "image", "button", "hotspot", "group"] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];

const objectBase = {
  id: Id,
  /** Name shown in the timeline and in trigger tokens. */
  name: Name,
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
  rotation: z.number().default(0),
  flipH: z.boolean().default(false),
  flipV: z.boolean().default(false),
  timing: Timing.default({ start: 0, duration: null, showAlways: false }),
  /** Initial state (the States panel's drop-down). */
  initialState: Name.default("Normal"),
  /** Every state except Normal; Normal is the object's own look. */
  states: z.array(ObjState).default([]),
  alt: z.string().max(2000).default(""),
  /** Timeline accessibility toggle (spec §2, 3.115): hidden from screen readers and keyboard. */
  a11yHidden: z.boolean().default(false),
  /** Author focus order (beats Storyline: spec §17). Lower first; unset keeps reading order. */
  tabIndex: z.number().int().min(0).optional(),
  fill: Color.default("none"),
  stroke: Color.default("none"),
  strokeWidth: z.number().min(0).max(100).default(0),
  radius: z.number().min(0).default(0),
  opacity: z.number().min(0).max(100).default(100),
  text: z.string().max(32_767).default(""),
  textColor: Color.default("theme:dark1"),
  fontSize: z.number().min(4).max(400).default(24),
  fontFamily: z.string().max(200).optional(),
  align: z.enum(["left", "center", "right", "justify"]).default("left"),
  valign: z.enum(["top", "middle", "bottom"]).default("top"),
  /** Text autofit (spec §4). */
  autofit: z.enum(["expandWidth", "expandHeight", "fixed"]).default("expandHeight"),
  /** For "fixed": what overflowing text does. */
  overflow: z.enum(["visible", "scroll"]).default("visible"),
};

const ShapeObj = z.object({ ...objectBase, kind: z.literal("shape"), shape: z.enum(SHAPES).default("rect") });
const TextObj = z.object({ ...objectBase, kind: z.literal("text") });
const ImageObj = z.object({ ...objectBase, kind: z.literal("image"), src: z.string().min(1), decorative: z.boolean().default(false) });
const ButtonObj = z.object({
  ...objectBase,
  kind: z.literal("button"),
  shape: z.enum(SHAPES).default("roundRect"),
  /** Button set: only one member is Selected at a time (spec §4). */
  buttonSet: z.string().max(64).optional(),
});
const HotspotObj = z.object({
  ...objectBase,
  kind: z.literal("hotspot"),
  shape: z.enum(["rect", "ellipse"]).default("rect"),
  /** "Show Hand Cursor on Hover", on by default (spec §4). */
  handCursor: z.boolean().default(true),
});

type ObjectBase = z.infer<z.ZodObject<typeof objectBase>>;
export type SlideObject =
  | z.infer<typeof ShapeObj>
  | z.infer<typeof TextObj>
  | z.infer<typeof ImageObj>
  | z.infer<typeof ButtonObj>
  | z.infer<typeof HotspotObj>
  | (ObjectBase & { kind: "group"; children: SlideObject[] });

const GroupObj: z.ZodType<Extract<SlideObject, { kind: "group" }>> = z.lazy(() =>
  z.object({ ...objectBase, kind: z.literal("group"), children: z.array(SlideObjectSchema).default([]) }),
) as never;

export const SlideObjectSchema: z.ZodType<SlideObject> = z.lazy(() => z.union([ShapeObj, TextObj, ImageObj, ButtonObj, HotspotObj, GroupObj])) as never;

/* ---------------------------------------------------------------- triggers */

/** Player buttons are trigger targets like objects (spec §5 "Player" section). */
export const PLAYER_TARGETS = ["player:next", "player:prev", "player:submit"] as const;
export type PlayerTarget = (typeof PLAYER_TARGETS)[number];

/** "this" = the layer the trigger lives on. */
const LayerRef = Id;
const SlideTarget = z.union([Id, z.literal("next"), z.literal("previous")]);
const Operand = z.union([z.object({ value: z.union([z.boolean(), z.number(), z.string()]) }), z.object({ variable: VarRef })]);
export type Operand = z.infer<typeof Operand>;

export const Action = z.discriminatedUnion("do", [
  // Common
  z.object({ do: z.literal("changeState"), object: Id, state: Name.min(1) }),
  z.object({ do: z.literal("toggleState"), object: Id, state: z.enum(["Hidden", "Disabled"]) }),
  z.object({ do: z.literal("showLayer"), layer: LayerRef }),
  z.object({ do: z.literal("hideLayer"), layer: LayerRef }),
  z.object({ do: z.literal("jumpToSlide"), slide: SlideTarget }),
  z.object({ do: z.literal("jumpToScene"), scene: Id }),
  z.object({
    do: z.literal("jumpToTime"),
    to: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("time"), ms: Ms }),
      z.object({ kind: z.literal("cue"), cue: Id }),
      z.object({ kind: z.literal("offset"), ms: z.number().int() }),
      z.object({ kind: z.literal("start") }),
      z.object({ kind: z.literal("end") }),
    ]),
    /** Current layer by default; otherwise any visible layer (spec §5). */
    layer: LayerRef.optional(),
    then: z.enum(["keep", "play", "pause"]).default("keep"),
  }),
  z.object({ do: z.literal("lightboxSlide"), slide: Id }),
  z.object({ do: z.literal("closeLightbox") }),
  z.object({ do: z.literal("move"), object: Id, path: Id }),
  // Media
  z.object({ do: z.literal("playMedia"), object: Id }),
  z.object({ do: z.literal("pauseMedia"), object: Id }),
  z.object({ do: z.literal("stopMedia"), object: Id }),
  z.object({ do: z.literal("backgroundAudio"), op: z.enum(["play", "pause", "stop"]) }),
  // Project
  z.object({ do: z.literal("restartCourse") }),
  z.object({ do: z.literal("exitCourse") }),
  z.object({ do: z.literal("completeCourse"), status: z.enum(["completed", "passed", "failed"]).default("completed") }),
  // More
  z.object({
    do: z.literal("adjustVariable"),
    /** A project variable, or a settable built-in such as Player.ZoomToFit. */
    variable: VarRef,
    op: z.enum(["set", "add", "subtract", "multiply", "divide", "toggle"]),
    value: z.union([Operand, z.object({ random: z.object({ min: z.number().int().min(0), max: z.number().int().max(2_147_483_647) }) })]).optional(),
  }),
  z.object({ do: z.literal("pauseTimeline"), layer: LayerRef.optional() }),
  z.object({ do: z.literal("resumeTimeline"), layer: LayerRef.optional() }),
  z.object({ do: z.literal("openUrl"), url: z.string().min(1), window: z.enum(["new", "current"]).default("new") }),
  z.object({ do: z.literal("sendEmail"), to: z.string().min(1) }),
  z.object({ do: z.literal("executeJavaScript"), code: z.string().max(32_767) }),
  z.object({ do: z.literal("sendXapi"), statement: z.record(z.string(), z.unknown()) }),
  z.object({ do: z.literal("setFocus"), object: Id }),
  z.object({ do: z.literal("printSlide") }),
  // Quiz (scored in Phase 5)
  z.object({ do: z.literal("submitInteraction"), object: Id.optional() }),
  z.object({ do: z.literal("submitResults"), result: Id }),
  z.object({ do: z.literal("reviewResults"), result: Id }),
  z.object({ do: z.literal("resetResults"), result: Id, incorrectOnly: z.boolean().default(false) }),
  z.object({ do: z.literal("printResults"), result: Id }),
]);
export type Action = z.infer<typeof Action>;

/** A timeline: a layer's (by layer id) or an object's (motion paths: "when the timeline of the object starts"). */
const TimelineRef = Id;

export const When = z.discriminatedUnion("on", [
  z.object({ on: z.literal("timelineStarts"), timeline: TimelineRef }),
  z.object({ on: z.literal("timelineEnds"), timeline: TimelineRef }),
  z.object({ on: z.literal("timelineReaches"), timeline: TimelineRef, at: z.union([z.object({ ms: Ms }), z.object({ cue: Id })]) }),
  z.object({ on: z.literal("click"), object: Id }),
  z.object({ on: z.literal("doubleClick"), object: Id }),
  z.object({ on: z.literal("rightClick"), object: Id }),
  z.object({ on: z.literal("clickOutside"), object: Id }),
  /** "Restore on mouse leave" undoes state changes and layers shown (SPEC-U §5). */
  z.object({ on: z.literal("hover"), object: Id, restore: z.boolean().default(true) }),
  z.object({ on: z.literal("draggedOver"), object: Id, target: Id }),
  z.object({ on: z.literal("droppedOn"), object: Id, target: Id }),
  z.object({ on: z.literal("sliderMoves"), object: Id }),
  z.object({ on: z.literal("dialTurns"), object: Id }),
  z.object({ on: z.literal("variableChanges"), variable: VarRef }),
  z.object({ on: z.literal("mediaCompletes"), object: Id }),
  /** key like "Enter", "a", "Ctrl+Shift+K"; object: only while it has focus. */
  z.object({ on: z.literal("keyPress"), key: z.string().min(1).max(40), object: Id.optional() }),
  z.object({ on: z.literal("losesFocus"), object: Id }),
  z.object({ on: z.literal("stateChanges"), object: Id, state: Name.min(1), cmp: z.enum(["to", "from"]).default("to") }),
  z.object({ on: z.literal("animationCompletes"), object: Id, animation: z.string().min(1) }),
  z.object({ on: z.literal("intersects"), object: Id, other: Id }),
  z.object({ on: z.literal("intersectionEnds"), object: Id, other: Id }),
  z.object({ on: z.literal("entersSlide"), object: Id }),
  z.object({ on: z.literal("leavesSlide"), object: Id }),
]);
export type When = z.infer<typeof When>;

export const COMPARE_OPS = ["eq", "neq", "lt", "gt", "lte", "gte", "between", "notBetween", "contains", "notContains", "eqIgnoreCase", "neqIgnoreCase"] as const;

export const Condition = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("variable"),
    /** How this joins the conditions before it; evaluated left to right (SPEC-U §5). Ignored on the first. */
    join: z.enum(["and", "or"]).default("and"),
    variable: VarRef,
    op: z.enum(COMPARE_OPS),
    value: Operand,
    /** Upper bound for between / notBetween (inclusive, spec §5). */
    value2: Operand.optional(),
  }),
  z.object({ kind: z.literal("object"), join: z.enum(["and", "or"]).default("and"), object: Id, op: z.enum(["is", "isNot"]), state: Name.min(1) }),
  z.object({ kind: z.literal("window"), join: z.enum(["and", "or"]).default("and"), dim: z.enum(["width", "height"]), op: z.enum(["lt", "gt", "lte", "gte", "eq", "neq"]), px: z.number() }),
]);
export type Condition = z.infer<typeof Condition>;

export const Trigger = z.object({
  id: Id,
  action: Action,
  when: When,
  conditions: z.array(Condition).default([]),
  /** Else (3.70): only meaningful with conditions. */
  else: Action.optional(),
  /** Disabled triggers aren't published (spec §5). */
  disabled: z.boolean().default(false),
});
export type Trigger = z.infer<typeof Trigger>;

/* ------------------------------------------------------------------ layers */

export const CuePoint = z.object({ id: Id, name: Name.default(""), ms: Ms });

const Revisit = z.enum(["auto", "resume", "reset"]);

/** Every layer property from spec §2. Ignored on the base layer. */
export const LayerProps = z.object({
  hideOtherLayers: z.boolean().default(true),
  hideBaseObjects: z.boolean().default(false),
  /** Per-object eye under "Base Layer Objects": base objects hidden while this layer shows. */
  hiddenBaseObjects: z.array(Id).default([]),
  preventClickOtherLayers: z.boolean().default(false),
  pauseBaseTimeline: z.boolean().default(false),
  hideWhenTimelineFinishes: z.boolean().default(false),
  /** Dialog: modal, focus-trapped, background dimmed; forces preventClickOtherLayers (3.64). */
  behavior: z.enum(["layer", "dialog"]).default("layer"),
  ariaLabelledBy: Id.optional(),
  ariaDescribedBy: Id.optional(),
  allowSeeking: z.enum(["yes", "no", "auto"]).default("auto"),
  revisit: Revisit.default("auto"),
});
export type LayerProps = z.infer<typeof LayerProps>;

export const Layer = z.object({
  id: Id,
  name: Name,
  /** Timeline length. New slides get 5 s (spec §2). */
  duration: Ms.default(5000),
  cuePoints: z.array(CuePoint).default([]),
  /** Bottom first: later objects sit on top (the timeline lists them top-first). */
  objects: z.array(SlideObjectSchema).default([]),
  triggers: z.array(Trigger).default([]),
  props: LayerProps.default(LayerProps.parse({})),
});
export type Layer = z.infer<typeof Layer>;

/* ------------------------------------------------------------------ slides */

export const SlideProps = z.object({
  /** SPEC-U §16 #11: Storyline's default for new slides is believed to be "By user". */
  advance: z.enum(["auto", "user"]).default("user"),
  revisit: Revisit.default("auto"),
  nav: z
    .object({ prev: z.boolean().default(true), next: z.boolean().default(true), submit: z.boolean().default(false), swipePrev: z.boolean().default(true), swipeNext: z.boolean().default(true) })
    .default({ prev: true, next: true, submit: false, swipePrev: true, swipeNext: true }),
});
export type SlideProps = z.infer<typeof SlideProps>;

export const Slide = z.object({
  id: Id,
  title: Name,
  layout: Id.optional(),
  background: Color.default("theme:light1"),
  base: Layer,
  layers: z.array(Layer).default([]),
  props: SlideProps.default(SlideProps.parse({})),
  notes: z.string().max(100_000).default(""),
});
export type Slide = z.infer<typeof Slide>;

export const Scene = z.object({ id: Id, name: Name, slides: z.array(Slide).default([]) });
export type Scene = z.infer<typeof Scene>;

/* ----------------------------------------------------------------- masters */

export const SlideLayout = z.object({ id: Id, name: Name, base: Layer, layers: z.array(Layer).default([]), hideBackgroundGraphics: z.boolean().default(false) });
export const SlideMaster = z.object({ id: Id, name: Name, base: Layer, layouts: z.array(SlideLayout).default([]) });
export type SlideMaster = z.infer<typeof SlideMaster>;

export const Theme = z.object({
  colors: z.record(z.enum(THEME_SLOTS), z.string().regex(/^#[0-9a-fA-F]{6}$/)),
  fonts: z.object({ heading: z.string(), body: z.string() }),
});
export type Theme = z.infer<typeof Theme>;

export const DEFAULT_THEME: Theme = {
  colors: {
    dark1: "#1b1f24",
    light1: "#ffffff",
    dark2: "#33415c",
    light2: "#eef1f5",
    accent1: "#2f6fde",
    accent2: "#e2733a",
    accent3: "#2e9d6b",
    accent4: "#9b51e0",
    accent5: "#d64561",
    accent6: "#1fa3b8",
    hyperlink: "#2f6fde",
    followedHyperlink: "#7b4fc9",
  },
  fonts: { heading: "Inter", body: "Inter" },
};

/* ----------------------------------------------------------------- project */

export const PlayerSettings = z.object({
  style: z.enum(["modern", "classic"]).default("modern"),
  title: z.boolean().default(true),
  sidebar: z.enum(["left", "right"]).default("left"),
  menu: z.boolean().default(true),
  /** Free / Restricted (only visited and the next) / Locked (only visited) (spec §9). */
  navigation: z.enum(["free", "restricted", "locked"]).default("free"),
  seekbar: z.enum(["off", "drag", "readOnly", "dragAfterCompletion"]).default("drag"),
  volume: z.boolean().default(true),
  captions: z.boolean().default(true),
  resume: z.enum(["prompt", "always", "never"]).default("prompt"),
  size: z.enum(["scaleToFill", "lockSize", "lockToFit"]).default("scaleToFill"),
  /** Colors & Effects: Modern Light / Dark, plus an accent (current menu item, seekbar…). SPEC-U: default theme. */
  colors: z.object({ theme: z.enum(["dark", "light"]).default("dark"), accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }).default({ theme: "dark" }),
  /** "Sidebar starts collapsed" (Modern). */
  sidebarCollapsed: z.boolean().default(false),
});
export type PlayerSettings = z.infer<typeof PlayerSettings>;

export const Project = z.object({
  format: z.literal("storyforge/1"),
  id: Id,
  title: Name,
  /** Story size (spec §1): 1920×1080 by default. */
  size: z.object({ w: z.number().int().min(100).max(8000), h: z.number().int().min(100).max(8000) }).default({ w: 1920, h: 1080 }),
  startScene: Id,
  scenes: z.array(Scene).min(1),
  masters: z.array(SlideMaster).default([]),
  variables: z.array(Variable).default([]),
  theme: Theme.default(DEFAULT_THEME),
  player: PlayerSettings.default(PlayerSettings.parse({})),
  /** xAPI activity IRI (Project.ActivityId). */
  activityId: z.string().default(""),
  locale: z.string().default("en"),
});
export type Project = z.infer<typeof Project>;
export type ProjectInput = z.input<typeof Project>;
