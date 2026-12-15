import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { Y, tryReadCourse } from "@courseforge/collab";
import { validateCourse } from "@courseforge/quality";
import type { SessionUser } from "./auth";
import { prisma } from "./db";
import { orgSettings } from "./org";
import { liveStats, type LiveStats } from "./live-packages";
import { publicBase, tavoroConfig, type TavoroConfig } from "./tavoro";

/**
 * The suite API (Tavoro docs/SUITE.md, step 2): Tavoro links cards to courses here.
 * Server to server, authenticated with the same client id and secret as "Sign in with
 * Tavoro". People are named by their Tavoro id (`sub`), so listing and creating
 * courses follow that person's CourseForge access.
 */

const h = (v: string) => createHash("sha256").update(v).digest();

/** The Tavoro connection, if the request carries its credentials. */
export async function suiteAuth(req: Request): Promise<TavoroConfig | null> {
  const c = tavoroConfig(await orgSettings());
  if (!c) return null;
  const m = /^Basic\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  if (!m) return null;
  const raw = Buffer.from(m[1]!, "base64").toString("utf8");
  const i = raw.indexOf(":");
  if (i < 0) return null;
  const id = decodeURIComponent(raw.slice(0, i));
  const secret = decodeURIComponent(raw.slice(i + 1));
  if (id !== c.clientId || !timingSafeEqual(h(secret), h(c.secret))) return null;
  return c;
}

export const unauthorized = () => Response.json({ error: "invalid_client" }, { status: 401, headers: { "cache-control": "no-store" } });

/** The CourseForge account linked to a Tavoro person, if they've signed in with Tavoro. */
export async function userForSub(sub: string | null): Promise<SessionUser | null> {
  if (!sub) return null;
  const u = await prisma.user.findUnique({ where: { tavoroSub: sub } });
  if (!u || u.disabledAt) return null;
  return { id: u.id, email: u.email, name: u.name, role: u.role };
}

export type CourseState = "draft" | "review" | "live";

/** What a Tavoro card shows about a course. Absolute URLs: Tavoro renders them. */
export interface CourseSummary {
  id: string;
  title: string;
  url: string;
  cover: string | null;
  lessons: number;
  micro: boolean;
  /** course, microlearning or deck (Training Deck). */
  format: string;
  state: CourseState;
  openComments: number;
  checks: { errors: number; warnings: number };
  owner: string;
  updatedAt: string;
  deleted: boolean;
  /** The course's live LMS packages (docs/SUITE.md, step 5); null when it has none. */
  live: {
    packages: number;
    standards: string[];
    version: number;
    publishedAt: string;
    launches: number;
    lastLaunchAt: string | null;
    /** From the player's anonymous reports; null until a launch reports. */
    results: { sessions: number; completed: number; passed: number; failed: number; avgScore: number | null; avgProgress: number | null } | null;
  } | null;
}

const abs = (src: string | undefined) => (!src ? null : /^https?:\/\//.test(src) ? src : `${publicBase()}${src.startsWith("/") ? "" : "/"}${src}`);

type LivePkg = { id: string; standard: string; version: number; publishedAt: Date; launches: number; lastLaunchAt: Date | null };

/** Live packages rolled up for a card: launches, and the players' anonymous results when any have reported. */
export function liveSummary(pkgs: LivePkg[], stats: Map<string, LiveStats>): CourseSummary["live"] {
  if (!pkgs.length) return null;
  const rs = pkgs.map((p) => stats.get(p.id)).filter((x): x is LiveStats => !!x);
  const sessions = rs.reduce((n, x) => n + x.sessions, 0);
  const sum = (k: "completed" | "passed" | "failed") => rs.reduce((n, x) => n + x[k], 0);
  const w = (k: "avgScore" | "avgProgress") => {
    const parts = rs.filter((x) => x[k] !== null);
    const weight = parts.reduce((n, x) => n + x.sessions, 0);
    return weight ? parts.reduce((n, x) => n + x[k]! * x.sessions, 0) / weight : null;
  };
  const score = w("avgScore");
  return {
    packages: pkgs.length,
    standards: [...new Set(pkgs.map((p) => p.standard))],
    version: Math.max(...pkgs.map((p) => p.version)),
    publishedAt: new Date(Math.max(...pkgs.map((p) => p.publishedAt.getTime()))).toISOString(),
    launches: pkgs.reduce((n, p) => n + p.launches, 0),
    lastLaunchAt: pkgs.some((p) => p.lastLaunchAt) ? new Date(Math.max(...pkgs.map((p) => p.lastLaunchAt?.getTime() ?? 0))).toISOString() : null,
    results: sessions ? { sessions, completed: sum("completed"), passed: sum("passed"), failed: sum("failed"), avgScore: score === null ? null : Math.round(score), avgProgress: w("avgProgress") } : null,
  };
}

/** Summaries for these courses (missing ones are left out). */
export async function summarize(ids: string[]): Promise<CourseSummary[]> {
  if (!ids.length) return [];
  const now = new Date();
  const rows = await prisma.course.findMany({
    where: { id: { in: ids.slice(0, 200) } },
    include: {
      owner: { select: { name: true } },
      reviewLinks: { where: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, select: { id: true } },
      livePackages: { where: { revokedAt: null }, select: { id: true, standard: true, version: true, publishedAt: true, launches: true, lastLaunchAt: true } },
      _count: { select: { comments: { where: { status: "OPEN", parentId: null } } } },
    },
  });
  const stats = await liveStats(rows.flatMap((r) => r.livePackages.map((p) => p.id)));
  return rows.map((r) => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(r.yjsState));
    const c = tryReadCourse(doc);
    let checks = { errors: 0, warnings: 0 };
    if (c) {
      try {
        const v = validateCourse(c);
        checks = { errors: v.counts.error, warnings: v.counts.warning };
      } catch {
        /* a course the validator can't read still gets a summary */
      }
    }
    return {
      id: r.id,
      title: r.title,
      url: `${publicBase()}/courses/${r.id}`,
      cover: abs(c?.cover.image?.src),
      lessons: c?.lessons.length ?? 0,
      micro: c?.format === "microlearning",
      format: c?.format ?? "course",
      state: r.livePackages.length ? "live" : r.reviewLinks.length ? "review" : "draft",
      openComments: r._count.comments,
      checks,
      owner: r.owner.name,
      updatedAt: r.updatedAt.toISOString(),
      deleted: !!r.deletedAt,
      live: liveSummary(r.livePackages, stats),
    };
  });
}

/** Tavoro's cards linked to a course (for "Open in Tavoro"); empty if Tavoro can't be reached. */
export async function tavoroLinks(courseId: string): Promise<{ key: string; title: string; url: string; project: string | null; board: string }[]> {
  const c = tavoroConfig(await orgSettings());
  if (!c) return [];
  try {
    const res = await fetch(`${c.url}/api/suite/course-links?course=${encodeURIComponent(courseId)}`, {
      headers: { authorization: `Basic ${Buffer.from(`${encodeURIComponent(c.clientId)}:${encodeURIComponent(c.secret)}`).toString("base64")}`, accept: "application/json" },
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const j = (await res.json()) as { cards?: { key: string; title: string; url: string; project: string | null; board: string }[] };
    return Array.isArray(j.cards) ? j.cards.slice(0, 20) : [];
  } catch {
    return [];
  }
}
