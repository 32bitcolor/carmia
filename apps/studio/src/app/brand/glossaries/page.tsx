import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { GlossaryManager } from "@/components/brand/GlossaryManager";
import { requireUser } from "@/lib/auth";
import { listGlossaries } from "@/lib/translation-glossaries";

export const metadata = { title: "Translation glossaries" };

export default async function GlossariesPage() {
  const user = await requireUser();
  const glossaries = await listGlossaries();
  return (
    <AppShell user={user} active="brand">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <p className="text-[13px] text-ink-3">
            <Link href="/brand" className="underline underline-offset-2">
              Brand kits
            </Link>{" "}
            / Translation glossaries
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight">Translation glossaries</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">
            Your organization’s approved translations of its terms, and the names never to translate. Choose a glossary when you translate a course: its terms go to your translators in the XLIFF file and to AI assistants, and imported translations are checked against it.{" "}
            <Link href="/help/translation-glossaries" className="font-semibold text-accent underline underline-offset-2">
              How glossaries work
            </Link>
          </p>
        </div>
        <GlossaryManager initial={glossaries} canEdit={user.role !== "VIEWER"} />
      </main>
    </AppShell>
  );
}
