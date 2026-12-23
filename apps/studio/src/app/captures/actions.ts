"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { VIEWPORT_LIMITS } from "@carmia/capture";
import { requireUser } from "@/lib/auth";
import { CaptureTrashError, deleteCapture, deleteCollection, purgeCaptures, restoreCapture, restoreCollection } from "@/lib/capture-trash";
import { prisma } from "@/lib/db";

type Kind = "collection" | "screen";
type Result = { ok: true; href?: string } | { ok: false; error: string };
async function tidy(fn: () => Promise<string | void>): Promise<Result> {
  try {
    const href = await fn();
    revalidatePath("/captures", "layout");
    return { ok: true, ...(href && { href }) };
  } catch (e) {
    if (e instanceof CaptureTrashError) return { ok: false, error: e.message };
    console.error("[capture-trash]", e);
    return { ok: false, error: "Something went wrong. Try again." };
  }
}

/** Owners, or whoever made it, can delete a collection or a screen. It waits in Deleted for 30 days. */
export async function deleteCapturesAction(kind: Kind, id: string): Promise<Result> {
  const user = await requireUser();
  return tidy(async () => {
    if (kind === "collection") return (await deleteCollection(user, String(id)), `/captures?deleted=${encodeURIComponent(String(id))}`);
    return `/captures/${(await deleteCapture(user, String(id))).collectionId}?deleted=${encodeURIComponent(String(id))}`;
  });
}
export async function restoreCapturesAction(kind: Kind, id: string): Promise<Result> {
  const user = await requireUser();
  return tidy(async () => {
    if (kind === "collection") return (await restoreCollection(user, String(id)), `/captures/${encodeURIComponent(String(id))}`);
    return `/captures/${(await restoreCapture(user, String(id))).collectionId}`;
  });
}
export async function purgeCapturesAction(kind: Kind, id: string): Promise<Result> {
  const user = await requireUser();
  return tidy(() => purgeCaptures(user, kind === "collection" ? "collection" : "screen", String(id)));
}

export async function renameCollectionAction(form: FormData) {
  const user = await requireUser();
  if (user.role === "VIEWER") return;
  const id = String(form.get("id") ?? "");
  const name = String(form.get("name") ?? "").trim().slice(0, 200);
  if (name) await prisma.webCaptureCollection.update({ where: { id }, data: { name } });
  redirect(`/captures/${id}`);
}

/** The collection's screen size: capture sessions offer to resize the browser to it ("Resize to match collection?"). */
export async function setCollectionSizeAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id") ?? "");
  if (user.role === "VIEWER") redirect(`/captures/${id}`);
  const w = Math.round(Number(form.get("width"))), h = Math.round(Number(form.get("height")));
  const L = VIEWPORT_LIMITS;
  if (w >= L.minWidth && w <= L.maxWidth && h >= L.minHeight && h <= L.maxHeight) await prisma.webCaptureCollection.update({ where: { id }, data: { viewportWidth: w, viewportHeight: h } });
  redirect(`/captures/${id}`);
}

/** Recapture reminders for a collection: every N days (30, 60, 90 or 180), or off. */
export async function setRecaptureReminderAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id") ?? "");
  if (user.role === "VIEWER") redirect(`/captures/${id}`);
  const n = Number(form.get("every"));
  const every = [30, 60, 90, 180].includes(n) ? n : null;
  await prisma.webCaptureCollection.update({ where: { id }, data: { recaptureEveryDays: every, recaptureRemindedAt: null } });
  redirect(`/captures/${id}`);
}

/** The app connection server recapture signs in with for this collection (empty: none). */
export async function setCollectionConnectionAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id") ?? "");
  if (user.role === "VIEWER") redirect(`/captures/${id}`);
  const connection = String(form.get("connection") ?? "");
  const c = connection ? await prisma.appConnection.findUnique({ where: { id: connection }, select: { id: true } }) : null;
  await prisma.webCaptureCollection.update({ where: { id }, data: { appConnectionId: c?.id ?? null } });
  redirect(`/captures/${id}`);
}

/** Recapture one screen from Carmia's server (server recapture): it waits in recapture review. */
export async function recaptureFromServerAction(captureId: string) {
  const user = await requireUser();
  const { recaptureFromServer } = await import("@/lib/server-recapture");
  try {
    return await recaptureFromServer(user, captureId);
  } catch (e) {
    // Expected problems come back as results; anything thrown is unexpected: logged, not shown (it may hold paths).
    console.error("[server-recapture]", e);
    const { CaptureEditError } = await import("@/lib/capture-edits");
    return { ok: false as const, error: e instanceof CaptureEditError ? e.message : "That recapture didn't work. Try again; if it keeps failing, ask whoever runs this Carmia to check the server log." };
  }
}

/** Recapture every screen of a collection in the background; opens the run's page. */
export async function startServerRunAction(_: { error?: string } | undefined, form: FormData): Promise<{ error?: string } | undefined> {
  const user = await requireUser();
  const id = String(form.get("id") ?? "");
  const { startRun, RunError } = await import("@/lib/server-recapture-runs");
  let run: string;
  try {
    run = await startRun(user, id);
  } catch (e) {
    if (e instanceof RunError) return { error: e.message };
    throw e;
  }
  redirect(`/captures/${id}/runs/${run}`);
}

export async function cancelServerRunAction(form: FormData) {
  const user = await requireUser();
  const { cancelRun } = await import("@/lib/server-recapture-runs");
  await cancelRun(user, String(form.get("run") ?? ""));
  revalidatePath(`/captures/${String(form.get("id") ?? "")}`, "layout");
}

export async function setServerScheduleAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id") ?? "");
  const every = String(form.get("every") ?? "off");
  const { isRunSchedule, setRunSchedule } = await import("@/lib/server-recapture-runs");
  if (user.role !== "VIEWER" && isRunSchedule(every)) await setRunSchedule(user, id, every);
  redirect(`/captures/${id}`);
}
