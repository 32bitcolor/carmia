import { redirect } from "next/navigation";
import { normalizeCode } from "@/lib/live-checkpoints";

export const metadata = { title: "Join a presentation" };

/** Public: the audience types the code on the presenter's screen. */
export default async function JoinPage({ searchParams }: { searchParams: Promise<{ code?: string; missing?: string }> }) {
  const sp = await searchParams;
  if (sp.code && normalizeCode(sp.code).length === 6) redirect(`/join/${normalizeCode(sp.code)}`);
  const wrong = sp.code !== undefined || sp.missing !== undefined;
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-6 px-6 py-10">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight">Join a presentation</h1>
        <p className="mt-1 text-[15px] text-ink-2">Enter the code on the presenter&rsquo;s screen.</p>
      </div>
      <form method="get" className="grid gap-3">
        <label htmlFor="code" className="text-[13px] font-semibold text-ink-2">
          Code
        </label>
        <input
          id="code"
          name="code"
          required
          autoFocus
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={8}
          inputMode="text"
          aria-describedby={wrong ? "code-error" : undefined}
          aria-invalid={wrong || undefined}
          className="h-14 w-full min-w-0 rounded-lg border border-control bg-white px-4 text-center font-mono text-[26px] tracking-[0.3em] uppercase"
        />
        {wrong && (
          <p id="code-error" role="alert" className="text-[14px] text-red-700">
            No live presentation has that code. Check it and try again.
          </p>
        )}
        <button className="btn-primary h-12 text-[16px]">Join</button>
      </form>
      <p className="text-[12.5px] text-ink-3">No account needed. Your answers are anonymous.</p>
    </main>
  );
}
