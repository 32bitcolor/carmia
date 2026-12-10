import "server-only";
import { readCourse, setBlockField, setCourseFields, setLessonField } from "@courseforge/collab";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import type * as Y from "yjs";
import { ASSET_DIR } from "./assets";
import type { SessionUser } from "./auth";
import { cleanRecipe, shoot, storeImage, type RecipeInput } from "./capture";
import { pageName } from "./capture-types";
import { prisma } from "./db";
import { captureErrorSummary } from "./friendly-error";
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
  /** Temporary messaging removed before the capture (banners, pop-ups, toasts…). */
  cleaned?: string[];
  /** Where sign-in stopped (data URL, fields blacked out). */
  debug?: string;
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
  void execute(run.id, user, scope, threshold).catch(failRun(run.id));
  return run.id;
}

const failRun = (runId: string) => async (e: unknown) => {
  const debug = e instanceof Error && "screenshot" in e && typeof e.screenshot === "string" ? e.screenshot : undefined;
  await prisma.captureRun.update({ where: { id: runId }, data: { status: "failed", finishedAt: new Date(), results: [{ recipeId: "", name: "Run", profile: "", status: "failed", error: (e instanceof Error ? e.message : String(e)).slice(0, 700), ...(debug && { debug }) }] } }).catch(() => {});
};

/** A run's live progress (CaptureRun.progress), for the progress screen. */
export type RunProgress = {
  phase?: "signing-in" | "finding" | "capturing" | "done";
  /** Finding pages: how many so far, and the page being checked. */
  found?: number;
  checking?: string;
  /** Capturing: how many screenshots in all, how many done, which one now, and since when (for the time left). */
  total?: number;
  done?: number;
  current?: string | null;
  capturingSince?: string;
};
async function setProgress(runId: string, patch: RunProgress) {
  const run = await prisma.captureRun.findUnique({ where: { id: runId }, select: { progress: true } });
  await prisma.captureRun.update({ where: { id: runId }, data: { progress: { ...((run?.progress as RunProgress) ?? {}), ...patch } } }).catch(() => {});
}

export type CrawlOptions = {
  /** Also capture again the pages that already have a screenshot (new versions when they changed). Default true. */
  refreshExisting?: boolean;
  maxPages?: number;
  maxDepth?: number;
  exclude?: string[]; urls?: (string | { url: string; name?: string })[]; width?: number; height?: number; scale?: number };

export type CrawlSummary = { found: number; added: number; alreadyCaptured: number; refreshed?: number; unsafeSkipped: number; truncated: boolean; phase: "finding" | "capturing" | "done" };

/**
 * Capture every page of an app (organisation owners): find its pages by following links (or use
 * the given addresses), add a screenshot recipe for each page that doesn't have one yet, and
 * capture them all, in the background. The run's report lists each page as new or failed.
 */
export async function startCrawl(user: SessionUser, profileId: string, opts: CrawlOptions = {}) {
  const crawl: CrawlSummary = { found: 0, added: 0, alreadyCaptured: 0, unsafeSkipped: 0, truncated: false, phase: "finding" };
  const run = await prisma.captureRun.create({ data: { startedById: user.id, scope: { profileId, crawl }, trigger: "crawl", progress: { phase: opts.urls?.length ? "capturing" : "signing-in" } } });
  void crawlInBackground(run.id, user, profileId, opts, crawl).catch(failRun(run.id));
  return run.id;
}

async function crawlInBackground(runId: string, user: SessionUser, profileId: string, opts: CrawlOptions, crawl: CrawlSummary) {
  const { discoverPages, pageKey } = await import("./capture");
  const profile = await prisma.captureProfile.findUniqueOrThrow({ where: { id: profileId }, include: { recipes: { select: { id: true, url: true } } } });
  const recipeFor = new Map(profile.recipes.map((r) => [pageKey(r.url, profile.startUrl), r.id]));
  let pages: { url: string; name: string; captured: boolean; section?: string }[];
  if (opts.urls?.length) {
    const have = new Set(profile.recipes.map((r) => pageKey(r.url, profile.startUrl)));
    const seen = new Set<string>();
    pages = opts.urls.slice(0, 500).flatMap((entry) => {
      const { url: u, name } = typeof entry === "string" ? { url: entry, name: undefined } : entry;
      let x: URL;
      try {
        x = new URL(u, profile.startUrl);
      } catch {
        return [];
      }
      const k = pageKey(x.toString());
      if (seen.has(k)) return [];
      seen.add(k);
      return [{ url: x.toString(), name: name?.trim().slice(0, 120) || pageName(x.toString()), captured: have.has(k) }];
    });
  } else {
    // While the renderer follows links, show how many pages it has found so far.
    const { discoveryProgress } = await import("./capture");
    const poll = setInterval(() => {
      void discoveryProgress(runId).then((p) => p && setProgress(runId, { phase: p.phase === "signing-in" ? "signing-in" : "finding", found: p.found, checking: p.checking }));
    }, 1500);
    const found = await discoverPages(profileId, { maxPages: opts.maxPages, maxDepth: opts.maxDepth, exclude: opts.exclude, jobId: runId }).finally(() => clearInterval(poll));
    await setProgress(runId, { phase: "finding", found: found.pages.length, checking: undefined });
    pages = found.pages;
    crawl.unsafeSkipped = found.skipped;
    crawl.truncated = found.truncated;
  }
  crawl.found = pages.length;
  crawl.alreadyCaptured = pages.filter((p) => p.captured).length;
  const fresh = pages.filter((p) => !p.captured);
  const ids: string[] = [];
  // Pages that already have a screenshot are captured again too (unless asked not to): changed
  // ones get a new version and the courses using them are updated for review, as in a refresh.
  const existing = opts.refreshExisting === false ? [] : [...new Set(pages.filter((p) => p.captured).flatMap((p) => recipeFor.get(pageKey(p.url)) ?? []))];
  crawl.refreshed = existing.length;
  for (const p of fresh) {
    const r = cleanRecipe({ name: p.name, url: p.url, width: opts.width, height: opts.height, scale: opts.scale, alt: `${profile.name}: the ${p.name} page${p.section ? ` (${p.section})` : ""}` } as RecipeInput);
    // Labelled with the navigation section it was found under, so the library groups them.
    ids.push((await prisma.captureRecipe.create({ data: { ...r, profileId, createdById: user.id, ...(p.section && { labels: [p.section.slice(0, 40)] }) } })).id);
  }
  crawl.added = ids.length;
  crawl.phase = "capturing";
  ids.push(...existing);
  await prisma.captureRun.update({ where: { id: runId }, data: { scope: { profileId, crawl } } });
  if (!ids.length) {
    crawl.phase = "done";
    await prisma.captureRun.update({ where: { id: runId }, data: { status: "done", finishedAt: new Date(), scope: { profileId, crawl } } });
    await setProgress(runId, { phase: "done", total: 0, done: 0 });
    return;
  }
  await execute(runId, user, { recipeIds: ids }, 0.00002, { dropFailedNew: true });
  crawl.phase = "done";
  await prisma.captureRun.update({ where: { id: runId }, data: { scope: { profileId, crawl } } });
}

async function execute(runId: string, user: SessionUser, scope: { profileId?: string; recipeIds?: string[] }, threshold: number, opts: { dropFailedNew?: boolean } = {}) {
  const recipes = await prisma.captureRecipe.findMany({
    where: { ...(scope.profileId && { profileId: scope.profileId }), ...(scope.recipeIds?.length && { id: { in: scope.recipeIds } }) },
    include: { profile: true, versions: { orderBy: { version: "desc" } } },
    orderBy: [{ profileId: "asc" }, { name: "asc" }],
  });
  const results: RunResult[] = [];
  const save = () => prisma.captureRun.update({ where: { id: runId }, data: { results } });
  await setProgress(runId, { phase: "capturing", total: recipes.length, done: 0, capturingSince: new Date().toISOString() });
  for (const [i, recipe] of recipes.entries()) {
    await setProgress(runId, { current: recipe.name, done: i });
    const r: RunResult = { recipeId: recipe.id, name: recipe.name, profile: recipe.profile.name, status: "unchanged" };
    results.push(r);
    try {
      // Fresh profile row: the session may have been renewed by the previous capture.
      const profile = await prisma.captureProfile.findUniqueOrThrow({ where: { id: recipe.profileId } });
      const shot = await shoot(profile, cleanRecipe(recipe as unknown as RecipeInput));
      if (shot.cleaned.length) r.cleaned = shot.cleaned;
      await prisma.captureRecipe.update({ where: { id: recipe.id }, data: { checkedAt: new Date() } });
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
      r.error = (e instanceof Error ? e.message : String(e)).slice(0, 700);
      if (e instanceof Error && "screenshot" in e && typeof e.screenshot === "string") r.debug = e.screenshot;
      // A page found by a crawl that couldn't be captured isn't kept as an empty recipe.
      if (opts.dropFailedNew && !recipe.versions.length) await prisma.captureRecipe.delete({ where: { id: recipe.id } }).catch(() => {});
    }
    await save();
  }
  await prisma.captureRun.update({ where: { id: runId }, data: { status: "done", finishedAt: new Date(), results } });
  await setProgress(runId, { phase: "done", done: recipes.length, current: null });
  const { notifyImageReviews } = await import("./image-review");
  await notifyImageReviews(runId).catch(() => {});
  const failed = results.filter((r) => r.status === "failed");
  if (failed.length) {
    const { notify, ownerIds } = await import("./notify");
    const names = failed.slice(0, 3).map((r) => r.name).join(", ") + (failed.length > 3 ? ` and ${failed.length - 3} more` : "");
    await notify([user.id, ...(await ownerIds())], {
      kind: "refresh-failed",
      title: `${failed.length} of ${results.length} screenshot${results.length === 1 ? "" : "s"} couldn't be refreshed`,
      body: `${names}. ${captureErrorSummary(failed[0]!.error)}`.slice(0, 600),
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
