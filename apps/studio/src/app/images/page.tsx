import { AppShell } from "@/components/AppShell";
import { ImageLibrary } from "@/components/capture/ImageLibrary";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const metadata = { title: "Images" };

type Search = { q?: string; source?: string };

/** The image library: every image in CourseForge (uploads, imports, screenshots), and screenshot recipes. */
export default async function ImagesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 100) ?? "";
  const source = sp.source === "screenshots" || sp.source === "uploads" ? sp.source : "all";
  const captured = (await prisma.captureVersion.findMany({ select: { assetKey: true } })).map((v) => v.assetKey);
  const [profiles, recipes, assets] = await Promise.all([
    prisma.captureProfile.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, startUrl: true } }),
    source === "uploads"
      ? Promise.resolve([])
      : prisma.captureRecipe.findMany({
          where: q ? { name: { contains: q, mode: "insensitive" } } : undefined,
          orderBy: { updatedAt: "desc" },
          include: { versions: { orderBy: { version: "desc" } }, profile: { select: { name: true } } },
        }),
    source === "screenshots"
      ? Promise.resolve([])
      : prisma.asset.findMany({
          where: { mime: { startsWith: "image/" }, ...(q && { name: { contains: q, mode: "insensitive" } }), key: { notIn: captured } },
          orderBy: { createdAt: "desc" },
          take: 120,
          select: { key: true, name: true, width: true, height: true, createdAt: true },
        }),
  ]);
  const keys = recipes.flatMap((r) => r.versions.map((v) => v.assetKey));
  const sizes = new Map((await prisma.asset.findMany({ where: { key: { in: keys } }, select: { key: true, width: true, height: true } })).map((a) => [a.key, a]));
  return (
    <AppShell user={user} active="images">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <ImageLibrary
          canCapture={user.role !== "VIEWER"}
          isOwner={user.role === "OWNER"}
          q={q}
          source={source}
          profiles={profiles}
          recipes={recipes.map((r) => ({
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
            alt: r.alt,
            versions: r.versions.map((v) => ({ version: v.version, src: `/assets/${v.assetKey}`, diff: v.diff, at: v.createdAt.toISOString(), width: sizes.get(v.assetKey)?.width ?? 0, height: sizes.get(v.assetKey)?.height ?? 0 })),
          }))}
          images={assets.map((a) => ({ src: `/assets/${a.key}`, name: a.name, width: a.width ?? 0, height: a.height ?? 0, at: a.createdAt.toISOString() }))}
        />
      </main>
    </AppShell>
  );
}
