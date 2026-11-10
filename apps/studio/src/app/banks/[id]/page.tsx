import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { LibraryBankEditor } from "@/components/banks/LibraryBankEditor";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getLibraryBank } from "@/lib/library-banks";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const b = await getLibraryBank((await params).id);
  return { title: b ? `${b.title} · Question bank` : "Question bank" };
}

export default async function BankPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const b = await getLibraryBank(id);
  if (!b) notFound();
  const owner = await prisma.libraryBank.findUnique({ where: { id }, select: { createdById: true } });
  return (
    <AppShell user={user} active="banks">
      <LibraryBankEditor
        id={b.id}
        initial={{ title: b.title, description: b.description, questions: b.items as unknown as Record<string, unknown>[] }}
        version={b.version}
        canEdit={user.role !== "VIEWER"}
        canDelete={user.role === "OWNER" || owner?.createdById === user.id}
        createdBy={b.createdBy}
      />
    </AppShell>
  );
}
