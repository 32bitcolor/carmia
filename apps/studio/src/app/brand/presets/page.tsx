import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { FormatPresetsEditor } from "@/components/brand/FormatPresetsEditor";
import { requireUser } from "@/lib/auth";
import { canEditPresets, getFormatPresets, presetEditors } from "@/lib/format-presets";

export const metadata = { title: "Format presets" };

export default async function FormatPresetsPage() {
  const user = await requireUser();
  const [presets, editors, canEdit] = await Promise.all([getFormatPresets(), presetEditors(), canEditPresets(user)]);
  return (
    <AppShell user={user} active="brand">
      <main className="mx-auto max-w-4xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <p className="text-[13px] text-ink-3">
            <Link href="/brand" className="underline underline-offset-2">
              Brand kits
            </Link>{" "}
            / Format presets
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight">Format presets</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">
            How new courses, microlearning and training decks start: theme choices, cover, menu, lesson headers and block defaults. They apply to content created from now on, not to existing, imported or duplicated content. Colours, fonts and logo still come from the brand kit.
          </p>
        </div>
        <FormatPresetsEditor initial={presets} editors={editors} canEdit={canEdit} isOwner={user.role === "OWNER"} />
      </main>
    </AppShell>
  );
}
