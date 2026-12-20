import { AppShell } from "@/components/AppShell";
import type { RecipeView } from "@/components/capture/CaptureTools";
import { AutoRefresh } from "@/components/capture/AutoRefresh";
import { Library } from "@/components/images/Library";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { screenCaptureEnabled } from "@/lib/features";
import { loadLibrary } from "@/lib/image-library";
import { parseFilters } from "@/lib/image-library-types";

export const metadata = { title: "Images" };

/** The image library: every image in Carmia (uploads, imports, screenshots) in folders, with labels, filters and freshness. */
export default async function ImagesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const filters = parseFilters(await searchParams);
  const capture = screenCaptureEnabled();
  const [lib, profiles, running] = await Promise.all([
    loadLibrary(filters),
    !capture ? [] : prisma.captureProfile.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, startUrl: true } }),
    !capture ? null : prisma.captureRun.findFirst({ where: { status: "running", startedAt: { gt: new Date(Date.now() - 3 * 3600_000) } }, orderBy: { startedAt: "desc" }, select: { id: true, trigger: true, progress: true } }),
  ]);
  const p = (running?.progress ?? {}) as { phase?: string; found?: number; total?: number; done?: number };
  const activeRun = running
    ? {
        id: running.id,
        text:
          p.phase === "capturing" && p.total
            ? `Taking screenshots: ${Math.min((p.done ?? 0) + 1, p.total)} of ${p.total}`
            : p.phase === "finding"
              ? `Finding pages: ${p.found ?? 0} so far`
              : running.trigger === "crawl"
                ? "Signing in to find pages"
                : "Starting",
        pct: p.phase === "capturing" && p.total ? Math.round(((p.done ?? 0) / p.total) * 100) : null,
      }
    : null;

  // Screenshot recipes for the items shown (to recapture, edit and see versions).
  const recipeIds = capture ? lib.items.flatMap((i) => (i.recipeId ? [i.recipeId] : [])) : [];
  const rows = await prisma.captureRecipe.findMany({ where: { id: { in: recipeIds } }, include: { versions: { orderBy: { version: "desc" } }, profile: { select: { name: true } } } });
  const sizes = new Map((await prisma.asset.findMany({ where: { key: { in: rows.flatMap((r) => r.versions.map((v) => v.assetKey)) } }, select: { key: true, width: true, height: true } })).map((a) => [a.key, a]));
  const recipes: Record<string, RecipeView> = {};
  for (const r of rows)
    recipes[r.id] = {
      id: r.id,
      name: r.name,
      profileId: r.profileId,
      profileName: r.profile.name,
      url: r.url,
      steps: r.steps as never,
      width: r.width,
      height: r.height,
      scale: r.scale,
      crop: r.crop,
      highlights: r.highlights as never,
      redactions: r.redactions as never,
      ignore: r.ignore as never,
      hide: r.hide as never,
      alt: r.alt,
      versions: r.versions.map((v) => ({ version: v.version, src: `/assets/${v.assetKey}`, diff: v.diff, at: v.createdAt.toISOString(), width: sizes.get(v.assetKey)?.width ?? 0, height: sizes.get(v.assetKey)?.height ?? 0 })),
    };

  return (
    <AppShell user={user} active="images">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        {activeRun && <AutoRefresh every={4000} />}
        <Library {...lib} capture={capture} activeRun={activeRun} filters={filters} recipes={recipes} profiles={profiles} canEdit={user.role !== "VIEWER"} isOwner={user.role === "OWNER"} />
      </main>
    </AppShell>
  );
}
