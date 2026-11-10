import "server-only";
import type { Course } from "@courseforge/schema";
import { prisma } from "./db";
import { orgSettings } from "./org";
import { postToTavoro, publicBase, tavoroConfig } from "./tavoro";

/**
 * Reviews → Tavoro (docs/TAVORO.md, suite step 4). When a review link is made, Tavoro gets a
 * card for it (on the board of the card this course is linked to), and each reviewer's
 * comment becomes a subtask of that card, done when the comment is resolved.
 *
 * The whole review is sent each time something changes, so Tavoro can repeat or miss a
 * message without drifting. A change that doesn't get through stays "pending" and is
 * retried on the scheduler's tick.
 */

interface TavoroResult {
  card: { id: string; key: string | null; title: string; url: string } | null;
  reason?: "no_linked_card" | "deleted";
  subtasks?: { created: number; updated: number };
}

const g = globalThis as typeof globalThis & { __cfReviewSync?: Map<string, { again: boolean }> };
const running: Map<string, { again: boolean }> = (g.__cfReviewSync ??= new Map());

const oneLine = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** Send one review link's current state to Tavoro. Never throws: a failure leaves it pending. */
export async function syncReviewToTavoro(linkId: string): Promise<"synced" | "unlinked" | "deleted" | "off" | "error"> {
  const org = await orgSettings();
  const c = tavoroConfig(org);
  if (!c) return "off";
  // One run per link at a time; a change that arrives meanwhile triggers one more run after.
  const busy = running.get(linkId);
  if (busy) {
    busy.again = true;
    return "synced";
  }
  const state = { again: false };
  running.set(linkId, state);
  try {
    for (;;) {
      state.again = false;
      const result = await syncOnce(linkId, c);
      if (!state.again) return result;
    }
  } catch (e) {
    console.error("[tavoro] review sync:", e instanceof Error ? e.message : e);
    return "error";
  } finally {
    running.delete(linkId);
  }
}

async function syncOnce(linkId: string, c: NonNullable<ReturnType<typeof tavoroConfig>>) {
  const link = await prisma.reviewLink.findUnique({ where: { id: linkId }, include: { createdBy: { select: { name: true, tavoroSub: true } } } });
  if (!link) return "deleted" as const;
  const course = link.snapshot as unknown as Course;
  const comments = await prisma.comment.findMany({ where: { reviewLinkId: linkId, parentId: null }, orderBy: { createdAt: "asc" }, take: 500 });
  const lessonName = (id: string | null) => {
    const i = course.lessons?.findIndex((l) => l.id === id) ?? -1;
    return i >= 0 ? `Lesson ${i + 1}: ${course.lessons[i]!.title}` : null;
  };
  const courseUrl = `${publicBase()}/courses/${link.courseId}?comments=1`;
  const body = {
    review: {
      id: link.id,
      title: link.title,
      course: { id: link.courseId, title: course.title ?? link.title, url: `${publicBase()}/courses/${link.courseId}` },
      createdBy: link.createdBy.tavoroSub,
      createdByName: link.createdBy.name,
      expiresAt: link.expiresAt?.toISOString() ?? null,
      comments: comments.map((m) => ({
        id: m.id,
        author: oneLine(m.authorName) || "A reviewer",
        text: m.body,
        where: [lessonName(m.lessonId), oneLine(m.context)].filter(Boolean).join(" · ") || undefined,
        url: courseUrl,
        resolved: m.status === "RESOLVED",
      })),
    },
  };
  let r: TavoroResult;
  try {
    r = await postToTavoro<TavoroResult>(c, "/api/suite/reviews", body);
  } catch (e) {
    console.error("[tavoro] review sync:", e instanceof Error ? e.message : e);
    return "error" as const;
  }
  if (r.card) {
    await prisma.reviewLink.update({ where: { id: linkId }, data: { tavoroSyncPending: false, tavoroSyncedAt: new Date(), tavoroCard: { key: r.card.key, title: r.card.title, url: r.card.url } } });
    return "synced" as const;
  }
  if (r.reason === "deleted") {
    // Someone deleted the card in Tavoro on purpose: stop sending.
    await prisma.reviewLink.update({ where: { id: linkId }, data: { tavoroSyncPending: false, tavoroSyncedAt: new Date(), tavoroCard: { deleted: true } } });
    return "deleted" as const;
  }
  // No card of this course in Tavoro yet: stays pending, so linking one later still gets the review across.
  await prisma.reviewLink.update({ where: { id: linkId }, data: { tavoroSyncPending: true, tavoroSyncedAt: new Date() } });
  return "unlinked" as const;
}

/** Note that a review link changed and tell Tavoro in the background. A no-op unless Tavoro is connected. */
export function queueReviewSync(linkId: string | null | undefined): void {
  if (!linkId) return;
  void (async () => {
    if (!tavoroConfig(await orgSettings())) return;
    await prisma.reviewLink.updateMany({ where: { id: linkId }, data: { tavoroSyncPending: true } });
    await syncReviewToTavoro(linkId);
  })().catch((e) => console.error("[tavoro] review sync:", e instanceof Error ? e.message : e));
}

const RETRY_WINDOW_MS = 30 * 86_400_000;

/** Retry reviews that haven't reached Tavoro (it was down, or the course had no card yet). */
export async function retryReviewSyncs(): Promise<number> {
  if (!tavoroConfig(await orgSettings())) return 0;
  const pending = await prisma.reviewLink.findMany({ where: { tavoroSyncPending: true, createdAt: { gt: new Date(Date.now() - RETRY_WINDOW_MS) } }, orderBy: { updatedAt: "desc" }, take: 25, select: { id: true } });
  let n = 0;
  for (const p of pending) if ((await syncReviewToTavoro(p.id)) === "synced") n++;
  return n;
}
