import { Said, useT } from "@carmia/blocks";
import { Check, Eye, EyeOff, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * A live checkpoint over the presented slide (gap plan C3): the knowledge check on the slide, opened to the room.
 * The audience joins at <studio>/join with the code (or the QR code) and answers on their phones; the bars fill
 * in as they do. "Show the answer" marks the right one on screen and on every phone. Leaving the slide closes it.
 * Only in the studio's Present mode (same origin, the presenter's session).
 */
interface State {
  state: "live" | "ended";
  code: string | null;
  joinUrl: string;
  blockId: string | null;
  revealed: boolean;
  question: { prompt: string; multiple: boolean; choices: { id: string; text: string; correct: boolean }[] } | null;
  counts: Record<string, number>;
  total: number;
}

export default function Checkpoint({ courseId, presentationId, blockId, onClose }: { courseId: string; presentationId: string; blockId: string; onClose: () => void }) {
  const t = useT();
  const url = `/api/courses/${encodeURIComponent(courseId)}/presentations/${encodeURIComponent(presentationId)}/checkpoint`;
  const [s, setS] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const post = (body: object, keepalive = false) => fetch(url, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive });

  useEffect(() => {
    let es: EventSource | null = null;
    let gone = false;
    post({ open: blockId })
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as (State & { error?: string }) | null;
        if (!r.ok || !j) throw new Error(j?.error ?? String(r.status));
        if (gone) return;
        setS(j);
        es = new EventSource(url, { withCredentials: true });
        es.onmessage = (e) => {
          const next = JSON.parse(e.data) as State | null;
          if (next) setS(next);
        };
      })
      .catch((e: unknown) => !gone && setError(t("deckPollFailed", { error: e instanceof Error ? e.message : "" })));
    root.current?.focus();
    return () => {
      gone = true;
      es?.close();
      // Leaving the slide (or the deck) closes the question for the room.
      void post({ close: true }, true).catch(() => {});
    };
  }, [blockId]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = s?.blockId === blockId ? s.question : null;
  const host = s ? s.joinUrl.replace(/^https?:\/\//, "") : "";
  return (
    <section
      ref={root}
      className="cf-checkpoint"
      data-surface="raised"
      aria-label={t("deckPollTitle")}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="cf-checkpoint__main">
        <p className="cf-checkpoint__eyebrow">{t("deckPollTitle")}</p>
        {error ? (
          <p className="cf-checkpoint__error" role="alert">
            {error}
          </p>
        ) : !q ? (
          <p className="cf-checkpoint__wait">…</p>
        ) : (
          <>
            <h2 className="cf-checkpoint__q"><Said text={q.prompt} /></h2>
            <ul className="cf-checkpoint__bars">
              {q.choices.map((c) => {
                const n = s!.counts[c.id] ?? 0;
                const pct = s!.total ? Math.round((n / s!.total) * 100) : 0;
                const right = s!.revealed && c.correct;
                return (
                  <li key={c.id} className="cf-checkpoint__bar" data-correct={right || undefined} data-dim={(s!.revealed && !c.correct) || undefined}>
                    <span className="cf-checkpoint__fill" style={{ transform: `scaleX(${pct / 100})` }} aria-hidden />
                    <span className="cf-checkpoint__label">
                      {right && <Check size="1em" aria-label={t("deckPollCorrect")} />}
                      <Said text={c.text} />
                    </span>
                    <span className="cf-checkpoint__pct">{pct}%</span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      <aside className="cf-checkpoint__join">
        {s?.code && (
          <>
            <p className="cf-checkpoint__joinat">
              {t("deckPollJoinAt")} <strong>{host}</strong>
            </p>
            <p className="cf-checkpoint__code" aria-label={`${t("deckPollCode")}: ${s.code.split("").join(" ")}`}>
              {s.code}
            </p>
            <img className="cf-checkpoint__qr" src={`/api/join/${s.code}/qr`} alt={t("deckPollQr")} width={220} height={220} />
            <p className="cf-checkpoint__count" aria-live="polite">
              {t("deckPollAnswers", { n: s.total })}
            </p>
          </>
        )}
        <div className="cf-checkpoint__actions">
          {q && (
            <button className="cf-btn" onClick={() => void post({ reveal: !s!.revealed }).then(async (r) => { if (r.ok) setS(await r.json()); })} aria-pressed={s!.revealed}>
              {s!.revealed ? <EyeOff size="1em" aria-hidden /> : <Eye size="1em" aria-hidden />} {s!.revealed ? t("deckPollHideAnswer") : t("deckPollReveal")}
            </button>
          )}
          <button className="cf-iconbtn" onClick={onClose} aria-label={t("deckPollClose")} title={t("deckPollClose")}>
            <X size="1.1em" />
          </button>
        </div>
      </aside>
    </section>
  );
}
