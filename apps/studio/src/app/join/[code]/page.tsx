import { redirect } from "next/navigation";
import { JoinSession } from "@/components/join/JoinSession";
import { findByCode, normalizeCode } from "@/lib/live-checkpoints";
import { inLinkOrg } from "@/lib/org-links";

export const metadata = { title: "Live questions" };

/** Public: an audience member's phone during a presented deck (live checkpoints). */
async function JoinCodePageInner({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeCode((await params).code);
  const p = await findByCode(code);
  if (!p) redirect(`/join?missing=${encodeURIComponent(code)}`);
  return <JoinSession code={code} title={p.course.title} lang={p.course.locale || "en"} />;
}

/** Renders in the organization the link belongs to (lib/org-links.ts). */
export default async function JoinCodePage(props: { params: Promise<{ code: string }> }) {
  return inLinkOrg("join", (await props.params).code, () => JoinCodePageInner(props));
}
