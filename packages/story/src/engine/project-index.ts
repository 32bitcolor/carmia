import type { Layer, Project, Scene, Slide, SlideObject, Trigger } from "../schema.ts";

export interface ObjectEntry {
  obj: SlideObject;
  /** The layer whose timeline drives it (master/layout objects run on the slide's base layer). */
  layerId: string;
  parent?: string;
  fromMaster: boolean;
}

export interface SlideEntry {
  slide: Slide;
  scene: Scene;
  /** 0-based position in project order. */
  index: number;
  sceneIndex: number;
  indexInScene: number;
  objects: Map<string, ObjectEntry>;
  layers: Map<string, Layer>;
  /** Master then layout base-layer triggers: they fire before the slide's (spec §5). */
  masterTriggers: Trigger[];
  masterObjects: SlideObject[];
}

function flatten(objs: readonly SlideObject[], layerId: string, out: Map<string, ObjectEntry>, fromMaster: boolean, parent?: string) {
  for (const obj of objs) {
    out.set(obj.id, { obj, layerId, parent, fromMaster });
    if (obj.kind === "group") flatten(obj.children, layerId, out, fromMaster, obj.id);
  }
}

/** Look-ups the runtime needs, built once per project. */
export class ProjectIndex {
  readonly slides: SlideEntry[] = [];
  private bySlide = new Map<string, SlideEntry>();
  readonly scenes: Scene[];
  readonly project: Project;

  constructor(project: Project) {
    this.project = project;
    this.scenes = project.scenes;
    let index = 0;
    project.scenes.forEach((scene, sceneIndex) => {
      scene.slides.forEach((slide, indexInScene) => {
        const objects = new Map<string, ObjectEntry>();
        const masterTriggers: Trigger[] = [];
        const masterObjects: SlideObject[] = [];
        if (slide.layout) {
          for (const m of project.masters) {
            const layout = m.layouts.find((l) => l.id === slide.layout);
            if (!layout) continue;
            const masterObjs = layout.hideBackgroundGraphics ? [] : m.base.objects;
            masterTriggers.push(...m.base.triggers, ...layout.base.triggers);
            masterObjects.push(...masterObjs, ...layout.base.objects);
          }
        }
        flatten(masterObjects, slide.base.id, objects, true);
        flatten(slide.base.objects, slide.base.id, objects, false);
        const layers = new Map<string, Layer>([[slide.base.id, slide.base]]);
        for (const l of slide.layers) {
          layers.set(l.id, l);
          flatten(l.objects, l.id, objects, false);
        }
        const e: SlideEntry = { slide, scene, index: index++, sceneIndex, indexInScene, objects, layers, masterTriggers, masterObjects };
        this.slides.push(e);
        this.bySlide.set(slide.id, e);
      });
    });
  }

  slide(id: string): SlideEntry | undefined {
    return this.bySlide.get(id);
  }

  firstSlideOf(sceneId: string): SlideEntry | undefined {
    return this.slides.find((s) => s.scene.id === sceneId);
  }

  get startSlide(): SlideEntry | undefined {
    return this.firstSlideOf(this.project.startScene) ?? this.slides[0];
  }
}

/** Kinds Storyline treats as interactive for "Automatically decide" revisiting (spec §1). */
const INTERACTIVE = new Set(["button", "hotspot"]);

/** "Automatically decide": slides/layers with buttons or stateful objects resume; simple ones reset. */
export function isInteractive(objects: Iterable<SlideObject>): boolean {
  for (const o of objects) {
    if (INTERACTIVE.has(o.kind) || o.states.length > 0) return true;
    if (o.kind === "group" && isInteractive(o.children)) return true;
  }
  return false;
}
