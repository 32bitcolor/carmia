import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { FontLibrary } from "@/components/brand/FontLibrary";
import { requireUser } from "@/lib/auth";
import { canManageBrands } from "@/lib/brand-kits";
import { listFamilies } from "@/lib/font-library";

export const metadata = { title: "Font library" };

export default async function FontLibraryPage() {
  const user = await requireUser();
  const [families, canManage] = await Promise.all([listFamilies(), canManageBrands(user)]);
  return (
    <AppShell user={user} active="brand">
      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <p className="text-[13px] text-ink-3">
            <Link href="/brand" className="underline underline-offset-2">
              Brand kits
            </Link>{" "}
            / Font library
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight">Font library</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">
            Your organization’s own fonts, with every weight and style they come in. Use them in brand kits and in any course’s Theme. Courses embed only the styles they use, and exports carry them along.
          </p>
        </div>
        <FontLibrary initial={families} canManage={canManage} />
      </main>
    </AppShell>
  );
}
