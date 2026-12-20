import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { KitEditor } from "@/components/brand/KitEditor";
import { requireUser } from "@/lib/auth";
import { brandEditors, canEditKit, getKit } from "@/lib/brand-kits";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const row = await getKit((await params).id);
  return { title: row ? `${row.name} · Brand kit` : "Brand kit" };
}

export default async function KitPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ imported?: string }> }) {
  const user = await requireUser();
  const row = await getKit((await params).id);
  if (!row) notFound();
  return (
    <AppShell user={user} active="brand">
      <KitEditor id={row.id} initial={row.kit} version={row.version} isDefault={row.isDefault} canEdit={canEditKit(user, row.kit, (await brandEditors()) === "everyone")} isOwner={user.role === "OWNER"} imported={(await searchParams).imported === "1"} />
    </AppShell>
  );
}
