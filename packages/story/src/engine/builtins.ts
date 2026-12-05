import type { VarValue } from "../schema.ts";
import type { ProjectIndex, SlideEntry } from "./project-index.ts";

/**
 * Storyline's built-in variables (spec §5, official list of Mar 4, 2026).
 * Menu.* follow project order until a custom menu exists (Phase 7).
 * Quiz result variables (<Result>.ScorePoints…) arrive with Phase 5.
 */

/** Built-ins an author may set with Adjust variable (default False / 100). */
export const SETTABLE_BUILTINS: Record<string, "boolean" | "number"> = {
  "Player.AccessibleText": "boolean",
  "Player.DisplayCaptions": "boolean",
  "Player.ZoomToFit": "boolean",
  "Player.BackgroundAudioVolume": "number",
};

export const SETTABLE_DEFAULTS: Record<string, VarValue> = {
  "Player.AccessibleText": false,
  "Player.DisplayCaptions": false,
  "Player.ZoomToFit": false,
  "Player.BackgroundAudioVolume": 100,
};

export const READONLY_BUILTINS = [
  "Project.SlideNumber",
  "Project.SlideTitle",
  "Project.SlideReference",
  "Project.SlidesViewed",
  "Project.TotalSlides",
  "Project.Progress",
  "Project.SceneNumber",
  "Project.ScenesViewed",
  "Project.TotalScenes",
  "Project.ElapsedTime",
  "Project.ActivityId",
  "Scene.SlideNumber",
  "Scene.SlidesViewed",
  "Scene.TotalSlides",
  "Scene.Progress",
  "Scene.ElapsedTime",
  "Slide.ElapsedTime",
  "Slide.Id",
  "Menu.SlideNumber",
  "Menu.SlideTitle",
  "Menu.SlideReference",
  "Menu.SlidesViewed",
  "Menu.TotalSlides",
  "Menu.Progress",
  "Menu.SectionNumber",
  "Menu.SectionsViewed",
  "Menu.TotalSections",
  "MenuSection.SlideNumber",
  "MenuSection.SlidesViewed",
  "MenuSection.TotalSlides",
  "MenuSection.Progress",
  "Player.LanguageCode",
  "Player.LanguageIsRightToLeft",
] as const;

export interface BuiltinContext {
  index: ProjectIndex;
  current: SlideEntry | undefined;
  viewedSlides: ReadonlySet<string>;
  viewedScenes: ReadonlySet<string>;
  projectElapsed: number;
  slideElapsed: ReadonlyMap<string, number>;
  sceneElapsed: ReadonlyMap<string, number>;
  activityId: string;
  locale: string;
  player: ReadonlyMap<string, VarValue>;
}

const RTL = /^(ar|he|fa|ur|ps|yi|dv|ku)(-|$)/i;
const pct = (n: number, d: number) => (d === 0 ? 0 : Math.round((n / d) * 100));

export function builtinValue(name: string, c: BuiltinContext): VarValue | undefined {
  const cur = c.current;
  const slides = c.index.slides;
  const scene = cur?.scene;
  const inScene = scene ? slides.filter((s) => s.scene.id === scene.id) : [];
  const viewedInScene = inScene.filter((s) => c.viewedSlides.has(s.slide.id)).length;
  // "Slide reference" is scene.slide, as in Story View (e.g. "1.3").
  const ref = cur ? `${cur.sceneIndex + 1}.${cur.indexInScene + 1}` : "";
  const [group, key] = name.split(".") as [string, string];
  const g = group === "Menu" ? "Project" : group === "MenuSection" ? "Scene" : group;
  switch (`${g}.${key}`) {
    case "Project.SlideNumber":
      return cur ? cur.index + 1 : 0;
    case "Project.SlideTitle":
      return cur?.slide.title ?? "";
    case "Project.SlideReference":
      return ref;
    case "Project.SlidesViewed":
      return c.viewedSlides.size;
    case "Project.TotalSlides":
      return slides.length;
    case "Project.Progress":
      return pct(c.viewedSlides.size, slides.length);
    case "Project.SceneNumber":
    case "Project.SectionNumber":
      return cur ? cur.sceneIndex + 1 : 0;
    case "Project.ScenesViewed":
    case "Project.SectionsViewed":
      return c.viewedScenes.size;
    case "Project.TotalScenes":
    case "Project.TotalSections":
      return c.index.scenes.length;
    case "Project.ElapsedTime":
      return c.projectElapsed;
    case "Project.ActivityId":
      return c.activityId;
    case "Scene.SlideNumber":
      return cur ? cur.indexInScene + 1 : 0;
    case "Scene.SlidesViewed":
      return viewedInScene;
    case "Scene.TotalSlides":
      return inScene.length;
    case "Scene.Progress":
      return pct(viewedInScene, inScene.length);
    case "Scene.ElapsedTime":
      return scene ? (c.sceneElapsed.get(scene.id) ?? 0) : 0;
    case "Slide.ElapsedTime":
      return cur ? (c.slideElapsed.get(cur.slide.id) ?? 0) : 0;
    case "Slide.Id":
      return cur?.slide.id ?? "";
    case "Player.LanguageCode":
      return c.locale;
    case "Player.LanguageIsRightToLeft":
      return RTL.test(c.locale);
  }
  return c.player.get(name);
}
