import { AppShell } from "@/components/AppShell";
import { Library } from "@/components/images/Library";
import { requireUser } from "@/lib/auth";
import { loadLibrary } from "@/lib/image-library";
import { parseFilters } from "@/lib/image-library-types";

export const metadata = { title: "Images" };

/** The image library: every image in Carmia (uploads, imports, screenshots) in folders, with labels, filters and freshness. */
export default async function ImagesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const filters = parseFilters(await searchParams);
  const lib = await loadLibrary(filters);
  return (
    <AppShell user={user} active="images">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <Library {...lib} filters={filters} canEdit={user.role !== "VIEWER"} />
      </main>
    </AppShell>
  );
}
