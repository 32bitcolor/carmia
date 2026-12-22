import { Lock, Star } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { ImportKitDialog } from "@/components/brand/ImportKitDialog";
import { requireUser } from "@/lib/auth";
import { BrandEditorsSetting } from "@/components/brand/BrandEditorsSetting";
import { brandEditors, canManageBrands, listKits } from "@/lib/brand-kits";

export const metadata = { title: "Brand kits" };

export default async function BrandPage() {
  const user = await requireUser();
  const [kits, editors, canManage] = await Promise.all([listKits(), brandEditors(), canManageBrands(user)]);
  return (
    <AppShell user={user} active="brand">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-bold tracking-tight">Brand kits</h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-2">
              Your organization’s colors, fonts, logo and voice. Import a brand from its website, a design-token file or a Claude/ChatGPT design-skill package, then apply it to any course. Every text color is checked for WCAG AA.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/brand/fonts" className="btn-ghost h-9 border border-line bg-white px-3 text-[13.5px]">
              Font library
            </Link>
            <Link href="/brand/presets" className="btn-ghost h-9 border border-line bg-white px-3 text-[13.5px]">
              Format presets
            </Link>
            <Link href="/brand/glossaries" className="btn-ghost h-9 border border-line bg-white px-3 text-[13.5px]">
              Translation glossaries
            </Link>
            {canManage && <ImportKitDialog />}
          </div>
        </div>

        {kits.length === 0 ? (
          <div className="card grid place-items-center gap-2 px-6 py-16 text-center">
            <p className="text-[15px] font-semibold">No brand kits yet</p>
            <p className="max-w-md text-sm text-ink-2">Import one from your website to get started. It takes a few seconds, and you can adjust everything afterwards.</p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {kits.map(({ id, kit, isDefault, updatedAt }) => {
              const logo = kit.logo.primary ?? kit.logo.onDark ?? kit.logo.mark;
              const swatches = [kit.colors.primary, kit.colors.secondary, kit.colors.accent, kit.colors.neutral].filter(Boolean) as string[];
              return (
                <li key={id}>
                  <Link href={`/brand/${id}`} className="card group block overflow-hidden transition hover:-translate-y-0.5 hover:shadow-[0_10px_30px_-12px_rgb(0_0_0/0.18)]">
                    <div className="flex h-28 items-center justify-center px-6" style={{ background: kit.logo.primary || !logo ? "#ffffff" : kit.colors.primary }}>
                      {logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logo.src} alt="" className="max-h-12 max-w-[70%] object-contain" />
                      ) : (
                        <span className="text-2xl font-bold" style={{ color: kit.colors.primary }}>
                          {kit.name}
                        </span>
                      )}
                    </div>
                    <div className="flex h-2">
                      {swatches.map((c) => (
                        <span key={c} className="flex-1" style={{ background: c }} />
                      ))}
                    </div>
                    <div className="space-y-1 p-4">
                      <p className="flex items-center gap-2 text-[15px] font-semibold">
                        {kit.name}
                        {isDefault && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900" title="New courses start with this kit">
                            <Star size={11} /> Applied by default
                          </span>
                        )}
                        {kit.locks.length > 0 && <Lock size={13} className="text-ink-3" aria-label="Locked" />}
                      </p>
                      <p className="text-[13px] text-ink-3">
                        {kit.typography.heading.family.replace(/ Variable$/, "")}
                        {kit.typography.body.family !== kit.typography.heading.family && ` + ${kit.typography.body.family.replace(/ Variable$/, "")}`} · Updated {updatedAt.toLocaleDateString()}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {user.role === "OWNER" && <BrandEditorsSetting initial={editors} />}
      </main>
    </AppShell>
  );
}
