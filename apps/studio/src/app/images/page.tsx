import { AppShell } from "@/components/AppShell";
import type { RecipeView } from "@/components/capture/CaptureTools";
import { Library } from "@/components/images/Library";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { loadLibrary } from "@/lib/image-library";
import { parseFilters } from "@/lib/image-library-types";

export const metadata = { title: "Images" };

/** The image library: every image in CourseForge (uploads, imports, screenshots) in folders, with labels, filters and freshness. */
export default async function ImagesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const filters = parseFilters(await searchParams);
  const [lib, profiles] = await Promise.all([loadLibrary(filters), prisma.captureProfile.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, startUrl: true } })]);

  // Screenshot recipes for the items shown (to recapture, edit and see versions).
  const recipeIds = lib.items.flatMap((i) => (i.recipeId ? [i.recipeId] : []));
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
      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8 lg:py-10">
        <Library {...lib} filters={filters} recipes={recipes} profiles={profiles} canEdit={user.role !== "VIEWER"} isOwner={user.role === "OWNER"} />
      </main>
    </AppShell>
  );
}
