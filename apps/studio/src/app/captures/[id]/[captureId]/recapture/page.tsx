import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import type { CaptureView } from "@/components/captures/CaptureFrame";
import { RecaptureCompare } from "@/components/captures/RecaptureCompare";
import { requireUser } from "@/lib/auth";
import { pendingOf } from "@/lib/capture-recapture";
import { prisma } from "@/lib/db";

export const metadata = { title: "Compare recapture" };

const OP_WORDS: Record<string, string> = {
  TEXT: "Changed text", HTML: "Changed HTML", STYLE: "Changed style", ATTR: "Changed attributes", HIDE: "Hidden", BLUR: "Blurred", REDACT: "Redacted",
  DELETE: "Deleted", DUPLICATE: "Duplicated", IMAGE: "Replaced image", BACKGROUND: "Changed background", INSERT: "Inserted content", EMBED: "Embedded video",
  FIND_REPLACE: "Find and replace", UP_TO_DATE: "Kept a date current", FORCE_HOVER: "Forced hover", SCROLL: "Scroll setting", OVERLAY: "Overlay passthrough",
  TETHER: "Pinned to another element", SCROLL_SYNC: "Linked scrolling", ANIMATE_TEXT: "Typing animation",
};

/** A recaptured screen next to the current one, with what happened to its edits; keep or discard it. */
export default async function RecapturePage({ params }: { params: Promise<{ id: string; captureId: string }> }) {
  const { id, captureId } = await params;
  const user = await requireUser();
  const cap = await prisma.webCapture.findUnique({ where: { id: captureId }, include: { collection: { select: { id: true, name: true } } } });
  if (!cap || cap.collectionId !== id) notFound();
  const p = pendingOf(cap.recapture);
  const back = `/captures/${id}/${cap.id}`;
  const current = { ...(cap as unknown as CaptureView), name: cap.name };
  const changed = p && p.base !== cap.version;
  return (
    <AppShell user={user} active="captures">
      <main className="mx-auto max-w-[1500px] space-y-5 px-6 py-6">
        <div>
          <p className="text-[13px] text-ink-3">
            <Link href="/captures" className="underline underline-offset-2">Captures</Link> /{" "}
            <Link href={`/captures/${id}`} className="underline underline-offset-2">{cap.collection.name}</Link> /{" "}
            <Link href={back} className="underline underline-offset-2">Screen {cap.position}</Link> / Recapture
          </p>
          <h1 className="mt-1 text-[22px] font-bold tracking-tight">Compare the recaptured screen</h1>
        </div>
        {!p ? (
          <section className="rounded-2xl border border-dashed border-line bg-white px-6 py-10 text-center text-sm text-ink-2">
            Nothing is waiting for this screen. <Link href={`/captures/${id}/capture?recapture=${cap.id}`} className="underline underline-offset-2">Recapture it</Link>, or go{" "}
            <Link href={back} className="underline underline-offset-2">back to the screen</Link>.
          </section>
        ) : (
          <>
            <section aria-label="Edits" className="space-y-2 rounded-xl border border-line bg-white px-4 py-3 text-sm shadow-sm">
              <p>
                {p.by.name ? `${p.by.name} recaptured it` : "Recaptured"} on {new Date(p.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                {p.url ? <> from <span className="break-all text-ink-3">{p.url}</span></> : null}.{" "}
                {p.total ? (
                  <span className="font-semibold">
                    {p.ops.length} of {p.total} edit{p.total === 1 ? "" : "s"} carried over.
                  </span>
                ) : (
                  "This screen had no edits."
                )}
                {p.draft ? ` Your unpublished editor changes carry over too${p.draft.lost ? ` (${p.draft.lost} couldn’t)` : ""}.` : ""}
              </p>
              {p.lost.length > 0 && (
                <div>
                  <p className="font-semibold text-red-700">Not carried over (redo these in the editor if you still need them):</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-2">
                    {p.lost.map((l) => (
                      <li key={l.index}>
                        Edit {l.index + 1}: {OP_WORDS[l.op] ?? l.op} on {l.element}. {l.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {changed && <p className="font-semibold text-red-700">This screen changed after it was recaptured (version {cap.version} now). Recapture it again to compare with the latest.</p>}
            </section>
            <RecaptureCompare
              current={current}
              next={{ id: cap.id, version: cap.version, viewport: p.viewport, scroll: p.scroll, click: p.click }}
              captureHref={back}
            />
          </>
        )}
      </main>
    </AppShell>
  );
}
