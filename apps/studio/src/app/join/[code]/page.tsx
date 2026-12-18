import { redirect } from "next/navigation";
import { JoinSession } from "@/components/join/JoinSession";
import { findByCode, normaliseCode } from "@/lib/live-checkpoints";

export const metadata = { title: "Live questions" };

/** Public: an audience member's phone during a presented deck (live checkpoints). */
export default async function JoinCodePage({ params }: { params: Promise<{ code: string }> }) {
  const code = normaliseCode((await params).code);
  const p = await findByCode(code);
  if (!p) redirect(`/join?missing=${encodeURIComponent(code)}`);
  return <JoinSession code={code} title={p.course.title} />;
}
