import { Layer, Project, Slide, SlideObjectSchema, type ProjectInput, type SlideObject, type Trigger } from "./schema.ts";

/**
 * Builders that produce what Storyline produces for a new project / slide,
 * including the default player triggers ("Jump to next slide when the user
 * clicks the Next button", spec §5).
 */

let counter = 0;
export const newId = (prefix = "id") => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

export function playerTriggers(): Trigger[] {
  return [
    { id: newId("t"), action: { do: "jumpToSlide", slide: "previous" }, when: { on: "click", object: "player:prev" }, conditions: [], disabled: false },
    { id: newId("t"), action: { do: "jumpToSlide", slide: "next" }, when: { on: "click", object: "player:next" }, conditions: [], disabled: false },
  ];
}

export function newLayer(name: string, id = newId("l")): Layer {
  return Layer.parse({ id, name });
}

export function newSlide(title = "Untitled Slide", id = newId("s")): Slide {
  const base = newLayer(title, `${id}-base`);
  base.triggers = playerTriggers();
  return Slide.parse({ id, title, base });
}

export function newProject(title = "Untitled Story"): Project {
  const slide = newSlide("Slide 1");
  const scene = { id: newId("sc"), name: "Untitled Scene", slides: [slide] };
  return Project.parse({ format: "storyforge/1", id: newId("p"), title, startScene: scene.id, scenes: [scene] } satisfies ProjectInput);
}

export function obj(input: Partial<SlideObject> & Pick<SlideObject, "kind">): SlideObject {
  return SlideObjectSchema.parse({ id: newId("o"), name: input.kind, x: 0, y: 0, w: 200, h: 100, ...input });
}
