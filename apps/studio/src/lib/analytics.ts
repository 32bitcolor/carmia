import "server-only";
import { accessibleCourses } from "./access";
import type { SessionUser } from "./auth";
import { prisma } from "./db";
import { LMS_STANDARDS, type LmsStandard } from "./lms-export";
import { liveStats } from "./live-packages";

/**
 * The Analytics page (Rise's Analytics): every way a course reaches learners that reports back to this server
 * (share links and live LMS packages), across the courses someone can see. Full LMS packages report only to
 * their LMS, so they aren't here.
 */

export type Delivery = {
  id: string;
  courseId: string;
  courseTitle: string;
  kind: "share" | "live";
  label: string;
  status: "live" | "off" | "expired";
  views: number;
  learners: number;
  finished: number;
  expectedAudience: number | null;
  completionRate: number | null;
  avgScore: number | null;
  lastActiveAt: Date | null;
};

export async function analyticsOverview(user: SessionUser, days = 30) {
  const ids = [...(await accessibleCourses(user)).keys()];
  const pkgs = ids.length
    ? await prisma.livePackage.findMany({ where: { courseId: { in: ids } }, select: { id: true, courseId: true, standard: true, title: true, revokedAt: true, expiresAt: true, launches: true, lastLaunchAt: true, expectedAudience: true, course: { select: { title: true } } } })
    : [];
  const pkgIds = pkgs.map((p) => p.id);
  const since = new Date(Date.now() - days * 86_400_000);
  const [stats, last, recent, surveys, recentSurveys] = await Promise.all([
    liveStats(pkgIds),
    pkgIds.length ? prisma.liveSession.groupBy({ by: ["livePackageId"], where: { livePackageId: { in: pkgIds } }, _max: { updatedAt: true } }) : [],
    pkgIds.length ? prisma.liveSession.count({ where: { livePackageId: { in: pkgIds }, startedAt: { gt: since } } }) : 0,
    pkgIds.length ? prisma.surveyResponse.count({ where: { livePackageId: { in: pkgIds } } }) : 0,
    pkgIds.length ? prisma.surveyResponse.count({ where: { livePackageId: { in: pkgIds }, createdAt: { gt: since } } }) : 0,
  ]);
  const lastBy = new Map(last.map((l) => [l.livePackageId, l._max.updatedAt]));
  const now = new Date();
  const deliveries: Delivery[] = pkgs.map((p) => {
    const s = stats.get(p.id);
    const learners = s?.sessions ?? 0;
    const finished = s ? s.completed + s.passed + s.failed : 0;
    return {
      id: p.id,
      courseId: p.courseId,
      courseTitle: p.course.title,
      kind: p.standard === "web" || p.standard === "lti" ? "share" : "live",
      label: p.standard === "web" ? "Share link" : p.standard === "lti" ? "LMS link (LTI)" : `Live ${LMS_STANDARDS[p.standard as LmsStandard] ?? p.standard}`,
      status: p.revokedAt ? "off" : p.expiresAt && p.expiresAt < now ? "expired" : "live",
      views: p.launches,
      learners,
      finished,
      expectedAudience: p.expectedAudience,
      completionRate: p.expectedAudience ? Math.min(1, finished / p.expectedAudience) : learners ? finished / learners : null,
      avgScore: s?.avgScore ?? null,
      lastActiveAt: lastBy.get(p.id) ?? p.lastLaunchAt ?? null,
    };
  });
  deliveries.sort((a, b) => +(b.lastActiveAt ?? 0) - +(a.lastActiveAt ?? 0) || a.courseTitle.localeCompare(b.courseTitle));
  const learners = deliveries.reduce((n, d) => n + d.learners, 0);
  const finished = deliveries.reduce((n, d) => n + d.finished, 0);
  // The average score across everyone with one (weighted by learners), not an average of averages.
  const scored = pkgIds.length ? await prisma.liveSession.aggregate({ where: { livePackageId: { in: pkgIds }, score: { not: null } }, _avg: { score: true } }) : null;
  return {
    days,
    totals: {
      courses: new Set(deliveries.map((d) => d.courseId)).size,
      deliveries: deliveries.length,
      learners,
      finished,
      completionRate: learners ? finished / learners : null,
      avgScore: scored?._avg.score != null ? Math.round(scored._avg.score) : null,
      recentLearners: recent,
      surveyResponses: surveys,
      recentSurveyResponses: recentSurveys,
    },
    deliveries,
  };
}

/** A Training Deck presented live from the studio (Analytics → Presented live, like Rise's "Presented in live sessions"). */
export type Presentation = { id: string; courseId: string; courseTitle: string; presenter: string; startedAt: Date; minutes: number; seen: number; slides: number; presenterView: boolean; checkpoints: number; answers: number };

/** The latest live presentations of the decks this person can open (a minute or more on screen; shorter ones were a quick check). */
export async function presentations(user: SessionUser, take = 50): Promise<Presentation[]> {
  const ids = [...(await accessibleCourses(user)).keys()];
  if (!ids.length) return [];
  const rows = await prisma.deckPresentation.findMany({
    where: { courseId: { in: ids } },
    orderBy: { startedAt: "desc" },
    take: take * 3,
    select: { id: true, courseId: true, startedAt: true, lastSeenAt: true, seen: true, slides: true, presenterView: true, checkpoints: true, _count: { select: { answers: true } }, course: { select: { title: true } }, user: { select: { name: true } } },
  });
  return rows
    .map((r) => ({
      id: r.id,
      courseId: r.courseId,
      courseTitle: r.course.title,
      presenter: r.user?.name ?? "Former member",
      startedAt: r.startedAt,
      minutes: Math.round((r.lastSeenAt.getTime() - r.startedAt.getTime()) / 60_000),
      seen: r.seen.length,
      slides: r.slides,
      presenterView: r.presenterView,
      checkpoints: Object.keys((r.checkpoints ?? {}) as object).length,
      answers: r._count.answers,
    }))
    // Under a minute was a quick check, unless the room was asked something.
    .filter((p) => p.minutes >= 1 || p.checkpoints > 0)
    .slice(0, take);
}
