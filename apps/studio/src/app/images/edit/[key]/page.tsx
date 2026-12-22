import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ImageEditor } from "@/components/image-editor/ImageEditor";
import { requireUser } from "@/lib/auth";
import { ImageEditError, loadImageEdit } from "@/lib/image-edit";

export const metadata = { title: "Edit image" };

/** The full-screen image editor: arrows, callouts, steps, blur, crop… in the brand's colors and font. */
export default async function EditImagePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const user = await requireUser();
  if (user.role === "VIEWER") redirect("/images");
  const r = await loadImageEdit(key).catch((e: unknown) => {
    if (!(e instanceof ImageEditError)) throw e;
    if (e.status === 404) notFound();
    return e.message;
  });
  if (typeof r === "string")
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="space-y-3">
          <h1 className="text-lg font-semibold">This image can&apos;t be edited</h1>
          <p className="text-sm text-ink-2">{r}</p>
          <Link href={`/images?open=i:${key}`} className="btn-primary h-9">Back to the image library</Link>
        </div>
      </main>
    );
  return <ImageEditor key={r.key} imageKey={r.key} name={r.name} baseSrc={r.baseSrc} initial={r.markup} courses={r.courses} kits={r.kits} />;
}
