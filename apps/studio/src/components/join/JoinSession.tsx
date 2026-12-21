"use client";

import { Check, X } from "lucide-react";
import { textDirection } from "@carmia/schema/labels";
import { useEffect, useRef, useState } from "react";

interface State {
  state: "waiting" | "open" | "revealed" | "ended";
  title: string;
  lang: string;
  question?: { blockId: string; prompt: string; multiple: boolean; choices: { id: string; text: string }[] };
  correctIds?: string[];
  counts?: Record<string, number>;
  total?: number;
  mine?: string[];
}

/** This phone's anonymous id (kept so a reload or a reconnect is still the same person). */
function voterId(): string {
  const make = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    const known = localStorage.getItem("cf-voter");
    if (known && /^[a-f0-9]{32}$/.test(known)) return known;
    const id = make();
    localStorage.setItem("cf-voter", id);
    return id;
  } catch {
    return make();
  }
}

/** An audience member's phone: the presenter's question when one is open, then how the room answered. */
export function JoinSession({ code, title, lang: initialLang }: { code: string; title: string; lang: string }) {
  const [voter] = useState(voterId);
  const [s, setS] = useState<State | null>(null);
  const [lost, setLost] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [sent, setSent] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const asked = useRef<string | undefined>(undefined);

  useEffect(() => {
    const es = new EventSource(`/api/join/${code}/stream?voter=${voter}`);
    es.onmessage = (e) => {
      setLost(false);
      const next = JSON.parse(e.data) as State | null;
      if (!next) return;
      // A new question: start fresh (with this phone's earlier answer, if it already gave one).
      if (next.question?.blockId !== asked.current) {
        asked.current = next.question?.blockId;
        setPicked(next.mine ?? []);
        setSent(next.mine ?? null);
        setError(null);
      }
      setS(next);
      if (next.state === "ended") es.close();
    };
    es.onerror = () => setLost(es.readyState !== EventSource.CLOSED);
    return () => es.close();
  }, [code, voter]);

  const q = s?.question;
  // The deck's title and questions are in the language it's presented in; this page's own words are the app's.
  const lang = s?.lang ?? initialLang;
  const content = { lang, dir: textDirection(lang) } as const;
  const submit = async () => {
    if (!q || !picked.length) return;
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/join/${code}/answer`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ voter, blockId: q.blockId, choiceIds: picked }) }).catch(() => null);
    setBusy(false);
    if (r?.ok) return setSent(picked);
    const j = (await r?.json().catch(() => null)) as { error?: string } | null;
    setError(j?.error ?? "Your answer didn't send. Check your connection and try again.");
  };
  const toggle = (id: string) => setPicked((p) => (q?.multiple ? (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]) : [id]));
  const changed = !sent || sent.length !== picked.length || picked.some((x) => !sent.includes(x));

  return (
    <main className="mx-auto min-h-dvh max-w-md space-y-5 px-5 py-8">
      <header>
        <p className="text-[12.5px] font-semibold uppercase tracking-wide text-ink-3">Live · {code}</p>
        <h1 className="text-[17px] font-semibold" {...content}>
          {s?.title ?? title}
        </h1>
      </header>
      {lost && (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-[13.5px] text-amber-900">
          Reconnecting…
        </p>
      )}

      {!s ? (
        <p className="text-[15px] text-ink-2">Connecting…</p>
      ) : s.state === "ended" ? (
        <section className="card space-y-1 p-5 text-center">
          <h2 className="text-[18px] font-bold">This session has ended</h2>
          <p className="text-[14px] text-ink-2">Thanks for taking part.</p>
        </section>
      ) : s.state === "waiting" || !q ? (
        <section className="card space-y-1 p-5 text-center" aria-live="polite">
          <h2 className="text-[18px] font-bold">You&rsquo;re in</h2>
          <p className="text-[14px] text-ink-2">Questions appear here when the presenter asks the room. Keep this page open.</p>
        </section>
      ) : (
        <section className="space-y-4" aria-labelledby="q">
          <h2 id="q" className="text-[21px] font-bold leading-snug" {...content}>
            {q.prompt}
          </h2>
          {s.state === "open" ? (
            <>
              <fieldset className="space-y-2.5" disabled={busy}>
                <legend className="mb-1 text-[13px] text-ink-3">{q.multiple ? "Choose all that apply." : "Choose one."}</legend>
                {q.choices.map((c) => {
                  const on = picked.includes(c.id);
                  return (
                    <label key={c.id} className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 text-[16px] transition ${on ? "border-accent bg-accent/5" : "border-line bg-white"}`}>
                      <input type={q.multiple ? "checkbox" : "radio"} name="choice" className="size-5 accent-[var(--color-accent)]" checked={on} onChange={() => toggle(c.id)} />
                      <span {...content}>{c.text}</span>
                    </label>
                  );
                })}
              </fieldset>
              <button className="btn-primary h-12 w-full text-[16px]" disabled={busy || !picked.length || !changed} onClick={submit}>
                {sent ? (changed ? "Change my answer" : "Answer sent") : "Send answer"}
              </button>
              <p role="status" className="min-h-5 text-center text-[13.5px] text-ink-2">
                {sent && !changed ? "Sent. You can change it until the presenter shows the answer." : ""}
              </p>
              {error && (
                <p role="alert" className="text-center text-[14px] text-red-700">
                  {error}
                </p>
              )}
            </>
          ) : (
            <ul className="space-y-2.5" aria-label="How the room answered">
              {q.choices.map((c) => {
                const right = s.correctIds?.includes(c.id);
                const mine = (s.mine ?? sent ?? []).includes(c.id);
                const n = s.counts?.[c.id] ?? 0;
                const pct = s.total ? Math.round((n / s.total) * 100) : 0;
                return (
                  <li key={c.id} className={`relative overflow-hidden rounded-xl border-2 px-4 py-3 ${right ? "border-emerald-600" : "border-line"} bg-white`}>
                    <span aria-hidden className={`absolute inset-y-0 left-0 ${right ? "bg-emerald-600/15" : "bg-black/[0.06]"}`} style={{ width: `${pct}%` }} />
                    <span className="relative flex items-center gap-2 text-[15.5px]">
                      {right ? <Check size={18} className="shrink-0 text-emerald-700" aria-label="Correct answer" /> : <X size={18} className="shrink-0 text-ink-3" aria-hidden />}
                      <span className="flex-1">
                        <span {...content}>{c.text}</span>
                        {mine && <span className="ml-1.5 text-[12.5px] font-semibold text-ink-2">(your answer)</span>}
                      </span>
                      <span className="tabular-nums font-semibold">{pct}%</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
