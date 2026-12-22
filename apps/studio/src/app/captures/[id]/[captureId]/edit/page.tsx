import { notFound, redirect } from "next/navigation";
import { CaptureEditor } from "@/components/capture-editor/CaptureEditor";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { folderList } from "@/lib/image-folder-list";

export const metadata = { title: "Edit capture" };

/** The full-screen capture editor (docs/capture/EDITOR-CONTRACT.md). */
export default async function EditCapturePage({ params }: { params: Promise<{ id: string; captureId: string }> }) {
  const { id, captureId } = await params;
  const user = await requireUser();
  const cap = await prisma.webCapture.findUnique({
    where: { id: captureId },
    include: {
      collection: { select: { id: true, name: true } },
      versions: { orderBy: { n: "desc" }, select: { n: true, source: true, createdAt: true, createdBy: { select: { name: true, email: true } } } },
    },
  });
  if (!cap || cap.collectionId !== id) notFound();
  if (user.role === "VIEWER") redirect(`/captures/${id}/${captureId}`);
  const captures = await prisma.webCapture.findMany({ where: { collectionId: id }, orderBy: { position: "asc" }, select: { id: true, name: true, position: true } });
  // Image library folders as an indented list, for Save as image.
  const folders = await folderList();
  const vp = cap.viewport as { width: number; height: number };
  return (
    <CaptureEditor
      capture={{
        id: cap.id,
        name: cap.name,
        url: cap.url,
        viewport: { width: vp.width, height: vp.height },
        scroll: (cap.scroll ?? []) as { cf: string; x: number; y: number }[],
        version: cap.version,
        collectionId: id,
        collectionName: cap.collection.name,
      }}
      captures={captures}
      image={{ name: `${cap.collection.name} – ${cap.name}`, alt: cap.title || cap.name, folders, hasClick: !!(cap.click as { cf?: string } | null)?.cf }}
      initialVersions={cap.versions.map((v) => ({ n: v.n, source: v.source, createdAt: v.createdAt.toISOString(), createdBy: v.createdBy }))}
    />
  );
}
