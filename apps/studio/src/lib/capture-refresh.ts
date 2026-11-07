import "server-only";
import { readCourse, setBlockField, setCourseFields, setLessonField } from "@courseforge/collab";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import type * as Y from "yjs";
import { ASSET_DIR } from "./assets";
import type { SessionUser } from "./auth";
import { cleanRecipe, shoot, storeImage, type RecipeInput } from "./capture";
import { prisma } from "./db";
import { findImageUsage } from "./image-usage";
import { withLiveDoc } from "./live-docs";

/**
 * Image refresh runs (docs/CAPTURE.md, phase 2): capture each screenshot recipe again, compare
 * it with the current version (outside ignore regions), keep it as a new version if it changed,
 * and point every course that uses an older version at it, recorded as a pending image update
 * for the course's owner to review.
 */

type Rect = { x: number; y: number; width: number; height: number };
export type RunResult = {
  recipeId: string;
  name: string;
  profile: string;
  status: "new" | "changed" | "unchanged" | "failed";
  diff?: number;
  from?: string;
  to?: string;
  error?: string;
  courses?: { courseId: string; title: string; places: number }[];
};

/** Share of pixels (0–1) that differ between a stored image and a new PNG, outside the ignore regions. Different sizes count as 1. */
export async function compareImages(prevKey: string, png: Buffer, ignore: Rect[]): Promise<number> {
  const [a, b] = await Promise.all([
    sharp(await readFile(join(ASSET_DIR, prevKey))).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);
  const { width: w, height: h } = a.info;
  if (w !== b.info.width || h !== b.info.height) return 1;
  const skip = new Uint8Array(w * h);
  for (const r of ignore) {
    for (let y = Math.max(0, r.y); y < Math.min(h, r.y + r.height); y++) skip.fill(1, y * w + Math.max(0, r.x), y * w + Math.min(w, r.x + r.width));
  }
  let changed = 0;
  let total = 0;
  for (let i = 0; i < w * h; i++) {
    if (skip[i]) continue;
    total++;
    const o = i * 4;
    // Small differences (anti-aliasing, colour rounding) don't count.
    if (Math.abs(a.data[o]! - b.data[o]!) > 24 || Math.abs(a.data[o + 1]! - b.data[o + 1]!) > 24 || Math.abs(a.data[o + 2]! - b.data[o + 2]!) > 24) changed++;
  }
  return total ? changed / total : 0;
}

type Place = { lessonId?: string; lessonTitle?: string; blockId?: string; path: (string | number)[] };

/** Replace every use of `from` srcs with `to` in a live course document; returns where. Keeps a picture's width/height in step. */
export function replaceImageInDoc(doc: Y.Doc, from: Set<string>, to: { src: string; width?: number; height?: number }): (Place & { was: string })[] {
  const course = readCourse(doc);
  const found: (Place & { was: string })[] = [];
  const walk = (v: unknown, path: (string | number)[], parent?: Record<string, unknown>) => {
    if (typeof v === "string" && from.has(v)) {
      const isMedia = path.at(-1) === "src" && parent && ("width" in parent || "height" in parent || "alt" in parent);
      const li = path[0] === "lessons" ? (path[1] as number) : undefined;
      const lesson = li !== undefined ? course.lessons[li] : undefined;
      found.push({ was: v, path, ...(lesson && { lessonId: lesson.id, lessonTitle: lesson.title }), ...(lesson && path[2] === "blocks" && { blockId: lesson.blocks[path[3] as number]?.id }) });
      const set = (p: (string | number)[], value: unknown) => {
        if (lesson && path[2] === "blocks") setBlockField(doc, lesson.blocks[path[3] as number]!.id, p.slice(4), value);
        else if (lesson) setLessonField(doc, lesson.id, p.slice(2), value);
        else setCourseFields(doc, p.reduceRight<unknown>((acc, k) => ({ [k]: acc }), value) as never);
      };
      set(path, to.src);
      if (isMedia && to.width && to.height) {
        const base = path.slice(0, -1);
        set([...base, "width"], to.width);
        set([...base, "height"], to.height);
      }
      return;
    }
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i]));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, [...path, k], v as Record<string, unknown>);
  };
  walk(course, []);
  return found;
}

/** Start a refresh run (organisation owners). It runs in the background; the run's results fill in as it goes. */
export async function startRefresh(user: SessionUser, scope: { profileId?: string; recipeIds?: string[] } = {}, threshold = 0.00002, trigger: "manual" | "scheduled" = "manual") {
  const run = await prisma.captureRun.create({ data: { startedById: user.id, threshold, scope, trigger } });
  void execute(run.id, user, scope, threshold).catch(async (e) => {
    await prisma.captureRun.update({ where: { id: run.id }, data: { status: "failed", finishedAt: new Date(), results: [{ recipeId: "", name: "Run", profile: "", status: "failed", error: e instanceof Error ? e.message : String(e) }] } }).catch(() => {});
  });
  return run.id;
}

async function execute(runId: string, user: SessionUser, scope: { profileId?: string; recipeIds?: string[] }, threshold: number) {
  const recipes = await prisma.captureRecipe.findMany({
    where: { ...(scope.profileId && { profileId: scope.profileId }), ...(scope.recipeIds?.length && { id: { in: scope.recipeIds } }) },
    include: { profile: true, versions: { orderBy: { version: "desc" } } },
    orderBy: [{ profileId: "asc" }, { name: "asc" }],
  });
  const results: RunResult[] = [];
  const save = () => prisma.captureRun.update({ where: { id: runId }, data: { results } });
  for (const recipe of recipes) {
    const r: RunResult = { recipeId: recipe.id, name: recipe.name, profile: recipe.profile.name, status: "unchanged" };
    results.push(r);
    try {
      // Fresh profile row: the session may have been renewed by the previous capture.
      const profile = await prisma.captureProfile.findUniqueOrThrow({ where: { id: recipe.profileId } });
      const shot = await shoot(profile, cleanRecipe(recipe as unknown as RecipeInput));
      const prev = recipe.versions[0];
      const diff = prev ? await compareImages(prev.assetKey, shot.png, [...((prev.ignoreRects as Rect[]) ?? []), ...shot.ignore]) : 1;
      r.diff = diff;
      if (prev && diff < threshold) {
        await save();
        continue;
      }
      const img = await storeImage(shot.png, recipe.name, user.id);
      const version = (prev?.version ?? 0) + 1;
      await prisma.captureVersion.create({ data: { recipeId: recipe.id, version, assetKey: img.key, diff: prev ? diff : null, runId, ignoreRects: shot.ignore } });
      r.status = prev ? "changed" : "new";
      r.from = prev ? `/assets/${prev.assetKey}` : undefined;
      r.to = img.src;
      if (prev) r.courses = await updateCourses(runId, user, recipe, recipe.versions.map((v) => `/assets/${v.assetKey}`), img);
    } catch (e) {
      r.status = "failed";
      r.error = (e instanceof Error ? e.message : String(e)).slice(0, 400);
    }
    await save();
  }
  await prisma.captureRun.update({ where: { id: runId }, data: { status: "done", finishedAt: new Date(), results } });
  const { notifyImageReviews } = await import("./image-review");
  await notifyImageReviews(runId).catch(() => {});
  const failed = results.filter((r) => r.status === "failed");
  if (failed.length) {
    const { notify, ownerIds } = await import("./notify");
    const names = failed.slice(0, 3).map((r) => r.name).join(", ") + (failed.length > 3 ? ` and ${failed.length - 3} more` : "");
    await notify([user.id, ...(await ownerIds())], {
      kind: "refresh-failed",
      title: `${failed.length} of ${results.length} screenshot${results.length === 1 ? "" : "s"} couldn't be refreshed`,
      body: `${names}. ${failed[0]!.error ?? ""}`.slice(0, 600),
      href: `/images/runs/${runId}`,
    }).catch(() => {});
  }
}

/** Point every course using an older version of the recipe at the new image; record each as a pending update. */
async function updateCourses(runId: string, user: SessionUser, recipe: { id: string; name: string }, oldSrcs: string[], img: { src: string; width: number; height: number }) {
  const from = new Set(oldSrcs);
  const usage = await findImageUsage(oldSrcs);
  const courses = new Map<string, string>();
  for (const uses of usage.values()) for (const u of uses) courses.set(u.courseId, u.courseTitle);
  const out: { courseId: string; title: string; places: number }[] = [];
  for (const [courseId, title] of courses) {
    const places = await withLiveDoc(courseId, user, "Image refresh", (doc) => replaceImageInDoc(doc, from, img), { write: true });
    if (!places.length) continue;
    await prisma.courseImageUpdate.create({
      data: { runId, courseId, recipeId: recipe.id, recipeName: recipe.name, fromSrc: places[0]!.was, toSrc: img.src, places: places.map(({ was: _, ...p }) => p) },
    });
    out.push({ courseId, title, places: places.length });
  }
  return out;
}
