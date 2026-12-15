import "server-only";
import { Y, tryReadCourse } from "@courseforge/collab";
import { PRESETS } from "@courseforge/design";
import { courseLevel, folderLevel, rootOf, type Level } from "./access-rules";
import { loadFolders } from "./access";
import type { SessionUser } from "./auth";
import { prisma } from "./db";

export type CourseStatus = "draft" | "review" | "live";
export type LibrarySort = "updated" | "created" | "title" | "title-desc";
export type LibraryView = "all" | "mine" | "team" | "shared" | "shortcuts" | "deleted";

/** Deleted courses stay restorable this long. */
export const TRASH_DAYS = 30;

export interface LibraryQuery {
  view?: LibraryView;
  folder?: string;
  q?: string;
  owner?: string; // "me" | a user id | undefined (anyone)
  status?: CourseStatus | "translation";
  /** "course", "microlearning" or "deck" (Rise's content type filter). */
  type?: "course" | "microlearning" | "deck";
  sort?: LibrarySort;
}

export interface LibraryCourse {
  id: string;
  title: string;
  description: string;
  lessons: number;
  /** A one-page microlearning rather than a course with lessons. */
  micro: boolean;
  /** A Training Deck (slides). */
  deck: boolean;
  cover?: string;
  color: string;
  owner: { id: string; name: string };
  locale: string;
  translation: boolean;
  inReview: boolean;
  live: boolean;
  openComments: number;
  level: Level;
  visibility: "PRIVATE" | "ORG";
  folderId: string | null;
  shortcut: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface LibraryFolder {
  id: string;
  name: string;
  kind: "PRIVATE" | "TEAM";
  level: Level;
  courses: number;
  folders: number;
  shortcut: boolean;
  members: number;
  everyone: boolean;
}

export interface Library {
  /** Courses this person can see at all (for the "x of y" count). */
  all: number;
  courses: LibraryCourse[];
  folders: LibraryFolder[];
  /** The folder being browsed, with the path to it (top first). */
  folder?: LibraryFolder & { parentId: string | null };
  path: { id: string; name: string }[];
}

const plain = (html = "") => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** Words to match, folded for case and accents. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

interface DocSummary {
  description: string;
  lessons: number;
  micro: boolean;
  deck: boolean;
  cover?: string;
  color: string;
  lessonTitles: string[];
}

/**
 * Decoded course facts, keyed by course id and the row's updatedAt, so listing
 * the library decodes a Yjs document only when a course has changed. On globalThis
 * because Next route handlers get separate module instances.
 */
const g = globalThis as unknown as { __cfLibSummaries?: Map<string, { at: number; s: DocSummary }> };
const summaries = (g.__cfLibSummaries ??= new Map());
const SUMMARY_MAX = 5000;

function summarise(state: Uint8Array): DocSummary {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  const c = tryReadCourse(doc);
  doc.destroy();
  const preset = PRESETS[c?.theme.preset ?? "meridian"] ?? PRESETS.meridian!;
  return {
    description: plain(c?.description),
    lessons: c?.lessons.length ?? 0,
    micro: c?.format === "microlearning",
    deck: c?.format === "deck",
    cover: c?.cover.image?.src,
    color: c?.theme.brand.primary ?? preset.primary,
    lessonTitles: c?.lessons.map((l) => l.title) ?? [],
  };
}

/**
 * The library as one person sees it: one view (all, my courses, team folders,
 * shared with me, shortcuts), optionally inside a folder, searched, filtered
 * and sorted. Organisation owners can open every course, but their library
 * lists what a member would see (Admin → Courses lists everything).
 */
export async function listLibrary(user: Pick<SessionUser, "id" | "role">, query: LibraryQuery = {}): Promise<Library> {
  const now = new Date();
  const view = query.view ?? "all";
  // Courses deleted more than TRASH_DAYS ago are removed for good: checked at most every 10 minutes
  // (it was a DELETE on every library page view), and never shown meanwhile (filtered below).
  const purge = globalThis as typeof globalThis & { __cfTrashPurgedAt?: number };
  const cutoff = new Date(now.getTime() - TRASH_DAYS * 86_400_000);
  if (now.getTime() - (purge.__cfTrashPurgedAt ?? 0) > 10 * 60_000) {
    purge.__cfTrashPurgedAt = now.getTime();
    await prisma.course.deleteMany({ where: { deletedAt: { lt: cutoff } } });
  }
  const listAs = { id: user.id, role: user.role === "OWNER" ? ("EDITOR" as const) : user.role };
  const [rows, folders, folderRows, shortcuts] = await Promise.all([
    prisma.course.findMany({
      where: { deletedAt: view === "deleted" ? { not: null, gte: cutoff } : null },
      omit: { yjsState: true },
      include: {
        owner: { select: { id: true, name: true } },
        shares: { where: { userId: user.id }, select: { level: true } },
        reviewLinks: { where: { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, select: { id: true } },
        livePackages: { where: { revokedAt: null }, select: { id: true } },
        _count: { select: { comments: { where: { status: "OPEN", parentId: null } } } },
      },
    }),
    loadFolders(),
    prisma.folder.findMany({ select: { id: true, name: true, kind: true, parentId: true, ownerId: true, everyone: true, _count: { select: { courses: true, children: true, members: true } } }, orderBy: { name: "asc" } }),
    prisma.shortcut.findMany({ where: { userId: user.id }, select: { courseId: true, folderId: true } }),
  ]);
  const starredCourses = new Set(shortcuts.map((x) => x.courseId).filter(Boolean));
  const starredFolders = new Set(shortcuts.map((x) => x.folderId).filter(Boolean));

  const folderOut = (f: (typeof folderRows)[number]): LibraryFolder => ({
    id: f.id,
    name: f.name,
    kind: f.kind,
    level: folderLevel(user, folders, f.id),
    courses: f._count.courses,
    folders: f._count.children,
    shortcut: starredFolders.has(f.id),
    members: f._count.members,
    everyone: !!f.everyone,
  });
  // Folders a member would see: their own private ones, team folders they belong to.
  const visibleFolder = (f: (typeof folderRows)[number]) => folderLevel(listAs, folders, f.id) !== "none";

  const words = fold(query.q ?? "")
    .split(/\s+/)
    .filter(Boolean);
  const courses: (LibraryCourse & { text: string })[] = [];
  const visible = rows.filter((r) => {
    const facts = { ownerId: r.ownerId, visibility: r.visibility, folderId: r.folderId, share: r.shares[0]?.level };
    return view === "deleted" ? courseLevel(listAs, facts, folders) === "manage" : courseLevel(listAs, facts, folders) !== "none";
  });
  // Only courses changed since they were last decoded need their document loaded.
  const stale = visible.filter((r) => summaries.get(r.id)?.at !== r.updatedAt.getTime()).map((r) => r.id);
  for (let i = 0; i < stale.length; i += 50) {
    const states = await prisma.course.findMany({ where: { id: { in: stale.slice(i, i + 50) } }, select: { id: true, updatedAt: true, yjsState: true } });
    for (const st of states) summaries.set(st.id, { at: st.updatedAt.getTime(), s: summarise(new Uint8Array(st.yjsState)) });
  }
  if (summaries.size > SUMMARY_MAX) for (const k of [...summaries.keys()].slice(0, summaries.size - SUMMARY_MAX)) summaries.delete(k);
  for (const r of visible) {
    const facts = { ownerId: r.ownerId, visibility: r.visibility, folderId: r.folderId, share: r.shares[0]?.level };
    // Deleted courses are listed (for restoring) only to the people who could delete them (filtered above).
    const sum = summaries.get(r.id)?.s ?? { description: "", lessons: 0, micro: false, color: PRESETS.meridian!.primary, lessonTitles: [] };
    const description = sum.description;
    courses.push({
      id: r.id,
      title: r.title,
      description,
      lessons: sum.lessons,
      micro: sum.micro,
      deck: sum.deck,
      cover: sum.cover,
      color: sum.color,
      owner: r.owner,
      locale: r.locale,
      translation: !!r.sourceId,
      inReview: r.reviewLinks.length > 0,
      live: r.livePackages.length > 0,
      openComments: r._count.comments,
      level: courseLevel(user, facts, folders),
      visibility: r.visibility,
      folderId: r.folderId,
      shortcut: starredCourses.has(r.id),
      deletedAt: r.deletedAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      text: fold([r.title, description, ...sum.lessonTitles].join(" ")),
    });
  }

  const current = query.folder ? folderRows.find((f) => f.id === query.folder && visibleFolder(f)) : undefined;
  const path: { id: string; name: string }[] = [];
  for (let f = current, i = 0; f && i < 32; f = folderRows.find((x) => x.id === f!.parentId), i++) path.unshift({ id: f.id, name: f.name });
  const inTeam = (c: LibraryCourse) => rootOf(folders, c.folderId)?.kind === "TEAM";

  let scope: typeof courses;
  let shownFolders: typeof folderRows;
  if (current) {
    scope = courses.filter((c) => c.folderId === current.id);
    shownFolders = folderRows.filter((f) => f.parentId === current.id && visibleFolder(f));
  } else if (view === "mine") {
    scope = courses.filter((c) => c.owner.id === user.id && !inTeam(c) && (!c.folderId || words.length > 0));
    shownFolders = folderRows.filter((f) => f.kind === "PRIVATE" && f.ownerId === user.id && !f.parentId);
  } else if (view === "team") {
    scope = words.length ? courses.filter(inTeam) : [];
    shownFolders = folderRows.filter((f) => f.kind === "TEAM" && !f.parentId && visibleFolder(f));
  } else if (view === "shared") {
    scope = courses.filter((c) => c.owner.id !== user.id && !inTeam(c));
    shownFolders = [];
  } else if (view === "deleted") {
    scope = courses;
    shownFolders = [];
  } else if (view === "shortcuts") {
    scope = courses.filter((c) => c.shortcut);
    shownFolders = folderRows.filter((f) => starredFolders.has(f.id) && visibleFolder(f));
  } else {
    scope = courses;
    shownFolders = [];
  }

  const owner = query.owner === "me" ? user.id : query.owner;
  const hits = scope.filter(
    (c) =>
      words.every((w) => c.text.includes(w)) &&
      (!owner || c.owner.id === owner) &&
      (!query.type || (query.type === "microlearning" ? c.micro : query.type === "deck" ? c.deck : !c.micro && !c.deck)) &&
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
  const folderHits = shownFolders.filter((f) => words.every((w) => fold(f.name).includes(w)));
  return {
    all: courses.length,
    courses: hits.map(({ text: _text, ...c }) => c),
    folders: folderHits.map(folderOut),
    ...(current && { folder: { ...folderOut(current), parentId: current.parentId } }),
    path,
  };
}

export const relative = (d: Date) => {
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
