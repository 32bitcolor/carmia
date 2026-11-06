import "server-only";
import { Y, tryReadCourse } from "@courseforge/collab";
import { PRESETS } from "@courseforge/design";
import { prisma } from "./db";

export type CourseStatus = "draft" | "review" | "live";
export type LibrarySort = "updated" | "created" | "title" | "title-desc";

export interface LibraryQuery {
  q?: string;
  owner?: string; // "me" | a user id | undefined (anyone)
  status?: CourseStatus | "translation";
  sort?: LibrarySort;
}

export interface LibraryCourse {
  id: string;
  title: string;
  description: string;
  lessons: number;
  cover?: string;
  color: string;
  owner: { id: string; name: string };
  locale: string;
  translation: boolean;
  inReview: boolean;
  live: boolean;
  openComments: number;
  createdAt: Date;
  updatedAt: Date;
}

const plain = (html = "") => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** Words to match, folded for case and accents. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Every course with what the library shows and filters on. Titles, descriptions
 * and lesson titles are read from each course document, so search covers more
 * than the denormalised title.
 */
export async function listLibrary(userId: string, query: LibraryQuery = {}): Promise<{ all: number; courses: LibraryCourse[] }> {
  const now = new Date();
  const rows = await prisma.course.findMany({
    include: {
      owner: { select: { id: true, name: true } },
      reviewLinks: { where: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, select: { id: true } },
      livePackages: { where: { revokedAt: null }, select: { id: true } },
      _count: { select: { comments: { where: { status: "OPEN", parentId: null } } } },
    },
  });
  const words = fold(query.q ?? "")
    .split(/\s+/)
    .filter(Boolean);
  const courses: (LibraryCourse & { text: string })[] = rows.map((r) => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(r.yjsState));
    const c = tryReadCourse(doc);
    const preset = PRESETS[c?.theme.preset ?? "meridian"] ?? PRESETS.meridian!;
    const description = plain(c?.description);
    return {
      id: r.id,
      title: r.title,
      description,
      lessons: c?.lessons.length ?? 0,
      cover: c?.cover.image?.src,
      color: c?.theme.brand.primary ?? preset.primary,
      owner: r.owner,
      locale: r.locale,
      translation: !!r.sourceId,
      inReview: r.reviewLinks.length > 0,
      live: r.livePackages.length > 0,
      openComments: r._count.comments,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      text: fold([r.title, description, ...(c?.lessons.map((l) => l.title) ?? [])].join(" ")),
    };
  });
  const owner = query.owner === "me" ? userId : query.owner;
  const hits = courses.filter(
    (c) =>
      words.every((w) => c.text.includes(w)) &&
      (!owner || c.owner.id === owner) &&
      (!query.status ||
        (query.status === "review" && c.inReview) ||
        (query.status === "live" && c.live) ||
        (query.status === "draft" && !c.inReview && !c.live) ||
        (query.status === "translation" && c.translation)),
  );
  const sort = query.sort ?? "updated";
  hits.sort((a, b) =>
    sort === "created" ? +b.createdAt - +a.createdAt : sort === "title" ? a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }) : sort === "title-desc" ? b.title.localeCompare(a.title, undefined, { sensitivity: "base", numeric: true }) : +b.updatedAt - +a.updatedAt,
  );
  return { all: courses.length, courses: hits.map(({ text: _text, ...c }) => c) };
}

export const relative = (d: Date) => {
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
