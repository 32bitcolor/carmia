"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireOwner, requireUser } from "@/lib/auth";
import { screenCaptureEnabled } from "@/lib/features";
import { captureRecipe, cleanHosts, cleanRecipe, open, seal, type Credentials, type RecipeInput } from "@/lib/capture";
import { prisma } from "@/lib/db";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string; screenshot?: string };
/** An error for the browser; capture errors carry a screenshot of where sign-in stopped (fields blacked out). */
const fail = (e: unknown): { ok: false; error: string; screenshot?: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong.", ...(e instanceof Error && "screenshot" in e && typeof e.screenshot === "string" && { screenshot: e.screenshot }) });

/* ------------------------------------------------------- profiles (owners) */

export interface ProfileForm {
  id?: string;
  name: string;
  startUrl: string;
  allowedHosts: string;
  loginMode: "auto" | "steps" | "none";
  loginSteps?: string;
  /** Blank keeps what's saved; "-" clears it. */
  username?: string;
  password?: string;
  totp?: string;
  /** Scheduled refresh runs. */
  schedule?: "off" | "daily" | "weekly";
  scheduleHour?: number;
  scheduleDay?: number;
  /** Cleanup before each screenshot. */
  cleanup?: boolean;
  hideSelectors?: string;
  hideWords?: string;
}

/** Create or update a capture profile. Credentials are write-only: blank keeps the saved value. */
export async function saveProfileAction(f: ProfileForm): Promise<Result<{ id: string }>> {
  try {
    if (!screenCaptureEnabled()) return { ok: false, error: "Screen capture is turned off." };
    const user = await requireOwner();
    let start: URL;
    try {
      start = new URL(f.startUrl.trim());
    } catch {
      return { ok: false, error: "Enter the start address, like https://console.example.com/." };
    }
    if (start.protocol !== "https:" && !(start.protocol === "http:" && process.env.CAPTURE_ALLOW_PRIVATE === "1")) return { ok: false, error: "The start address must use https." };
    const hosts = cleanHosts(f.allowedHosts || start.host);
    if (!hosts.length) hosts.push(start.host.toLowerCase());
    let loginSteps: unknown = null;
    if (f.loginMode === "steps") {
      try {
        loginSteps = JSON.parse(f.loginSteps || "[]");
        if (!Array.isArray(loginSteps)) throw new Error();
      } catch {
        return { ok: false, error: "Sign-in steps must be a JSON list of steps." };
      }
    }
    const existing = f.id ? await prisma.captureProfile.findUnique({ where: { id: f.id } }) : null;
    const saved = open<Credentials>(existing?.credentials) ?? {};
    const merge = (field: keyof Credentials, value?: string) => (value === "-" ? undefined : value?.trim() ? value.trim() : saved[field]);
    const credentials: Credentials = { username: merge("username", f.username), password: f.password === "-" ? undefined : f.password ? f.password : saved.password, totp: merge("totp", f.totp?.replace(/\s/g, "")) };
    const data = {
      name: f.name.trim().slice(0, 120) || start.host,
      startUrl: start.toString(),
      allowedHosts: hosts,
      loginMode: ["auto", "steps", "none"].includes(f.loginMode) ? f.loginMode : "auto",
      loginSteps: loginSteps ?? undefined,
      credentials: seal(credentials),
      schedule: f.schedule === "daily" || f.schedule === "weekly" ? f.schedule : "off",
      scheduleHour: Math.min(23, Math.max(0, Math.round(Number(f.scheduleHour ?? 6)) || 0)),
      scheduleDay: Math.min(6, Math.max(0, Math.round(Number(f.scheduleDay ?? 1)) || 0)),
      cleanup: f.cleanup !== false,
      hideSelectors: (f.hideSelectors ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 30).map((x) => x.slice(0, 300)),
      hideWords: (f.hideWords ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 30).map((x) => x.slice(0, 100)),
    };
    // A new or changed schedule starts counting from now (it doesn't run straight away for a time already passed today).
    const scheduleChanged = !existing || existing.schedule !== data.schedule || existing.scheduleHour !== data.scheduleHour || existing.scheduleDay !== data.scheduleDay;
    const p = existing
      ? await prisma.captureProfile.update({ where: { id: existing.id }, data: { ...data, ...(scheduleChanged && { lastScheduledAt: new Date() }), ...(existing.startUrl !== data.startUrl && { session: null, sessionAt: null }) } })
      : await prisma.captureProfile.create({ data: { ...data, lastScheduledAt: new Date(), createdById: user.id } });
    await audit(user, "capture.profile-saved", { type: "capture-profile", id: p.id, label: p.name });
    revalidatePath("/admin/capture");
    return { ok: true, data: { id: p.id } };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteProfileAction(id: string): Promise<Result> {
  try {
    if (!screenCaptureEnabled()) return { ok: false, error: "Screen capture is turned off." };
    const user = await requireOwner();
    const p = await prisma.captureProfile.delete({ where: { id } });
    await audit(user, "capture.profile-deleted", { type: "capture-profile", id, label: p.name });
    revalidatePath("/admin/capture");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Forget the saved browser session (the next capture signs in again). */
export async function signOutProfileAction(id: string): Promise<Result> {
  try {
    if (!screenCaptureEnabled()) return { ok: false, error: "Screen capture is turned off." };
    await requireOwner();
    await prisma.captureProfile.update({ where: { id }, data: { session: null, sessionAt: null } });
    revalidatePath("/admin/capture");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/* ---------------------------------------------------- recipes (editors up) */

async function requireEditor() {
  const user = await requireUser();
  if (user.role === "VIEWER") throw new Error("Viewers can't take screenshots.");
  return user;
}

/** Save a recipe and take its first screenshot (a new image in the library). */
export async function createCaptureAction(profileId: string, input: RecipeInput): Promise<Result<{ recipeId: string; src: string; width: number; height: number; version: number; cleaned: string[]; leftovers: { selector: string; text: string }[] }>> {
  try {
    if (!screenCaptureEnabled()) return { ok: false, error: "Screen capture is turned off." };
    const user = await requireEditor();
    const r = cleanRecipe(input);
    const recipe = await prisma.captureRecipe.create({ data: { ...r, profileId, createdById: user.id } });
    try {
      const shot = await captureRecipe(recipe.id, user.id);
      await audit(user, "capture.taken", { type: "capture", id: recipe.id, label: recipe.name });
      revalidatePath("/images");
      return { ok: true, data: { recipeId: recipe.id, src: shot.src, width: shot.width, height: shot.height, version: shot.version, cleaned: shot.cleaned, leftovers: shot.leftovers } };
    } catch (e) {
      // Keep the recipe only if it worked.
      await prisma.captureRecipe.delete({ where: { id: recipe.id } }).catch(() => {});
      throw e;
    }
  } catch (e) {
    return fail(e);
  }
}

/** Change a recipe and capture it again (a new version). */
export async function updateCaptureAction(recipeId: string, input: RecipeInput): Promise<Result<{ src: string; version: number; cleaned: string[]; leftovers: { selector: string; text: string }[] }>> {
  try {
    if (!screenCaptureEnabled()) return { ok: false, error: "Screen capture is turned off." };
    const user = await requireEditor();
    await prisma.captureRecipe.update({ where: { id: recipeId }, data: cleanRecipe(input) });
    const shot = await captureRecipe(recipeId, user.id);
    await audit(user, "capture.taken", { type: "capture", id: recipeId, label: input.name });
    revalidatePath("/images");
    return { ok: true, data: { src: shot.src, version: shot.version, cleaned: shot.cleaned, leftovers: shot.leftovers } };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteCaptureAction(recipeId: string): Promise<Result> {
  try {
    if (!screenCaptureEnabled()) return { ok: false, error: "Screen capture is turned off." };
    await requireEditor();
    // The images stay in the library (courses may use them); only the recipe goes.
    await prisma.captureRecipe.delete({ where: { id: recipeId } });
    revalidatePath("/images");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Where an image is used, in courses the person can open. */
export async function imageUsageAction(src: string): Promise<Result<{ courseId: string; courseTitle: string; lessonTitle?: string; blockId?: string }[]>> {
  try {
    const user = await requireUser();
    const { accessibleCourses } = await import("@/lib/access");
    const { findImageUsage } = await import("@/lib/image-usage");
    const ids = [...(await accessibleCourses(user)).keys()];
    const uses = (await findImageUsage([src], ids)).get(src) ?? [];
    return { ok: true, data: uses.map(({ courseId, courseTitle, lessonTitle, blockId }) => ({ courseId, courseTitle, lessonTitle, blockId })) };
  } catch (e) {
    return fail(e);
  }
}

/* ------------------------------------------------- refresh runs (owners) */

/** Capture screenshots again; changed ones get a new version and the courses using them are updated for review. */
export async function startRefreshAction(scope: { profileId?: string; recipeIds?: string[] } = {}): Promise<Result<{ runId: string }>> {
  try {
    if (!screenCaptureEnabled()) return { ok: false, error: "Screen capture is turned off." };
    const user = await requireOwner();
    const running = await prisma.captureRun.findFirst({ where: { status: "running", startedAt: { gt: new Date(Date.now() - 30 * 60_000) } } });
    if (running) return { ok: true, data: { runId: running.id } };
    const { startRefresh } = await import("@/lib/capture-refresh");
    const runId = await startRefresh(user, scope);
    revalidatePath("/images");
    return { ok: true, data: { runId } };
  } catch (e) {
    return fail(e);
  }
}

/* --------------------------------------------- image review and sign-off */

export interface ImageUpdateView {
  id: string;
  recipeName: string;
  fromSrc: string;
  toSrc: string;
  places: { lessonTitle?: string }[];
  status: string;
  createdAt: string;
}

/** A course's image updates (pending first), and whether this person can review them (course owner or organization owner). */
export async function imageReviewsAction(courseId: string): Promise<Result<{ canReview: boolean; updates: ImageUpdateView[] }>> {
  try {
    const user = await requireUser();
    const { courseAccess } = await import("@/lib/access");
    const level = await courseAccess(user, courseId);
    if (level === "none") return { ok: false, error: "Not found." };
    const rows = await prisma.courseImageUpdate.findMany({ where: { courseId, OR: [{ status: "pending" }, { reviewedAt: { gt: new Date(Date.now() - 7 * 86_400_000) } }] }, orderBy: [{ status: "asc" }, { createdAt: "asc" }] });
    return {
      ok: true,
      data: {
        canReview: level === "manage",
        // Pending first ("kept" and "reverted" sort after "pending" alphabetically, so order explicitly).
        updates: [...rows.filter((r) => r.status === "pending"), ...rows.filter((r) => r.status !== "pending")].map((r) => ({ id: r.id, recipeName: r.recipeName, fromSrc: r.fromSrc, toSrc: r.toSrc, places: r.places as { lessonTitle?: string }[], status: r.status, createdAt: r.createdAt.toISOString() })),
      },
    };
  } catch (e) {
    return fail(e);
  }
}

async function requireReviewer(updateOrCourse: { updateId?: string; courseId?: string }) {
  const user = await requireUser();
  const courseId = updateOrCourse.courseId ?? (await prisma.courseImageUpdate.findUniqueOrThrow({ where: { id: updateOrCourse.updateId! } })).courseId;
  const { courseAccess } = await import("@/lib/access");
  if ((await courseAccess(user, courseId)) !== "manage") throw new Error("Only the course's owner or an organization owner can review its image updates.");
  return user;
}

export async function keepImageAction(updateId: string): Promise<Result> {
  try {
    const user = await requireReviewer({ updateId });
    await (await import("@/lib/image-review")).keepImageUpdate(user, updateId);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
export async function revertImageAction(updateId: string): Promise<Result> {
  try {
    const user = await requireReviewer({ updateId });
    await (await import("@/lib/image-review")).revertImageUpdate(user, updateId);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
export async function signOffImagesAction(courseId: string): Promise<Result<{ kept: number }>> {
  try {
    const user = await requireReviewer({ courseId });
    const kept = await (await import("@/lib/image-review")).signOffImages(user, courseId);
    return { ok: true, data: { kept } };
  } catch (e) {
    return fail(e);
  }
}

/* ---------------------------------------------------------- notifications */

export async function markNotificationsReadAction(ids?: string[]): Promise<Result> {
  try {
    const user = await requireUser();
    await prisma.notification.updateMany({ where: { userId: user.id, readAt: null, ...(ids && { id: { in: ids } }) }, data: { readAt: new Date() } });
    revalidatePath("/notifications");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/* ------------------------------------------------- every page (owners) */

export interface CrawlForm {
  profileId: string;
  /** Also capture again pages that already have a screenshot. */
  refreshExisting?: boolean;
  maxPages?: number;
  maxDepth?: number;
  exclude?: string[];
  width?: number;
  height?: number;
  scale?: number;
  /** Capture just these (from Find pages, with their names); otherwise the crawl finds them itself. */
  urls?: { url: string; name?: string }[];
}

/** Find an app's pages to choose from (follows links for up to two minutes). */
export async function discoverPagesAction(f: CrawlForm): Promise<Result<{ pages: import("@/lib/capture").FoundPage[]; truncated: boolean; skipped: number }>> {
  try {
    if (!screenCaptureEnabled()) return { ok: false, error: "Screen capture is turned off." };
    const user = await requireOwner();
    const { discoverPages } = await import("@/lib/capture");
    const r = await discoverPages(f.profileId, { maxPages: f.maxPages, maxDepth: f.maxDepth, exclude: f.exclude, budgetMs: 120_000 });
    await audit(user, "capture.pages-found", { type: "capture-profile", id: f.profileId, label: `${r.pages.length} pages` });
    return { ok: true, data: r };
  } catch (e) {
    return fail(e);
  }
}

/** Capture every page of an app (or the chosen pages) as screenshots, in the background. */
export async function startCrawlAction(f: CrawlForm): Promise<Result<{ runId: string }>> {
  try {
    if (!screenCaptureEnabled()) return { ok: false, error: "Screen capture is turned off." };
    const user = await requireOwner();
    const running = await prisma.captureRun.findFirst({ where: { status: "running", startedAt: { gt: new Date(Date.now() - 60 * 60_000) } } });
    if (running) return { ok: false, error: "A screenshot run is already going. Wait for it to finish (see Refresh runs), then try again." };
    const { startCrawl } = await import("@/lib/capture-refresh");
    const runId = await startCrawl(user, f.profileId, f);
    const p = await prisma.captureProfile.findUnique({ where: { id: f.profileId }, select: { name: true } });
    await audit(user, "capture.crawl-started", { type: "capture-profile", id: f.profileId, label: p?.name ?? f.profileId }, { pages: f.urls?.length ?? "all", maxPages: f.maxPages ?? 150 });
    revalidatePath("/images");
    return { ok: true, data: { runId } };
  } catch (e) {
    return fail(e);
  }
}
