"use client";

import { BarChart3, Check, Copy, ExternalLink, Link2, Upload, X } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createShareLinkAction, deleteShareLinkAction, publishShareLinkAction, shareLinksAction, turnOffShareLinkAction, updateShareLinkAction } from "@/app/courses/share-actions";
import type { Guestbook, ShareLinkRow } from "@/lib/share-links";
import { PackageLanguages, PublishLanguages, useTranslations } from "./PublishLanguages";

const BOOKS: { id: Guestbook; label: string; hint: string }[] = [
  { id: "off", label: "No guestbook", hint: "Anyone with the link starts straight away. Results are anonymous." },
  { id: "name", label: "Ask for a name", hint: "Learners type their name first, so results show who did what." },
  { id: "email", label: "Ask for a name and email", hint: "For following up. Emails are shown only to owners and you." },
];

const day = (d: Date | string | null) => {
  if (!d) return "";
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
/** The end of a chosen day in the author's own time zone, as an instant the server can store. */
const endOfDay = (d: string) => new Date(`${d}T23:59:59`).toISOString();
const pct = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);

/** Rise's Quick Share: a public link to the published course, with an optional guestbook, and its results. */
export function ShareLinkDialog({ courseId, courseLocale = "en", readOnly, onClose }: { courseId: string; courseLocale?: string; readOnly: boolean; onClose: () => void }) {
  const [links, setLinks] = useState<ShareLinkRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const [book, setBook] = useState<Guestbook>("off");
  const [audience, setAudience] = useState("");
  const [expires, setExpires] = useState("");
  const [password, setPassword] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  // Multi-language publishing: translations on the same link (learners choose at launch).
  const translations = useTranslations(courseId);
  const [langs, setLangs] = useState<string[]>([]);

  const reload = useCallback(async () => {
    const r = await shareLinksAction(courseId);
    if (r.ok) setLinks(r.data ?? []);
    else setNote({ text: r.error, error: true });
  }, [courseId]);
  useEffect(() => void reload(), [reload]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  async function run(key: string, fn: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(key);
    setNote(null);
    const r = await fn();
    setBusy(null);
    setNote(r.ok ? { text: done } : { text: r.error ?? "Something went wrong.", error: true });
    if (r.ok) await reload();
    return r.ok;
  }
  async function copy(l: ShareLinkRow) {
    await navigator.clipboard.writeText(l.url).catch(() => undefined);
    setCopied(l.id);
    setNote({ text: "Link copied." });
    setTimeout(() => setCopied((c) => (c === l.id ? null : c)), 2000);
  }

  const label = "mb-1.5 block text-[13px] font-semibold text-ink-2";
  const small = "btn-ghost h-8 border border-line px-2 text-[12.5px]";
  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        initial={{ y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 8, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="max-h-[90vh] w-[min(660px,100%)] overflow-y-auto rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 id="share-title" className="text-[15px] font-semibold">
            Share link
          </h2>
          <button aria-label="Close" className="btn-ghost h-8 px-2" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <div className="space-y-5 p-5">
          <p className="text-sm text-ink-2">
            A public link to the course as it is now. Anyone with it can take the course in their browser, with no LMS. Later changes reach learners when you choose <b>Publish update</b>. Progress, scores and survey answers are collected here.
          </p>

          {!readOnly && (
            <section aria-labelledby="new-share" className="space-y-3 rounded-xl border border-line p-4">
              <h3 id="new-share" className="text-[14px] font-semibold">
                New share link
              </h3>
              <fieldset>
                <legend className={label}>Guestbook</legend>
                <div className="space-y-1.5">
                  {BOOKS.map((b) => (
                    <label key={b.id} className="flex cursor-pointer items-start gap-2.5 text-sm">
                      <input type="radio" name="guestbook" className="mt-1" checked={book === b.id} onChange={() => setBook(b.id)} />
                      <span>
                        <span className="font-semibold">{b.label}</span>
                        <span className="block text-[12.5px] text-ink-3">{b.hint}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className={label}>
                    Expected audience <span className="font-normal text-ink-3">(optional)</span>
                  </span>
                  <input className="field" id="share-audience" type="number" min={1} inputMode="numeric" value={audience} onChange={(e) => setAudience(e.target.value)} aria-describedby="share-audience-help" />
                  <span id="share-audience-help" className="mt-1 block text-[12px] text-ink-3">
                    How many people you're sending it to: the completion rate counts against this.
                  </span>
                </label>
                <label className="block">
                  <span className={label}>
                    Expires <span className="font-normal text-ink-3">(optional)</span>
                  </span>
                  <input className="field" id="share-expires" type="date" min={day(new Date())} value={expires} onChange={(e) => setExpires(e.target.value)} />
                  <span className="mt-1 block text-[12px] text-ink-3">The link stops working at the end of this day.</span>
                </label>
                <label className="block sm:col-span-2">
                  <span className={label}>
                    Password <span className="font-normal text-ink-3">(optional)</span>
                  </span>
                  <input className="field" id="share-password" type="text" autoComplete="off" spellCheck={false} minLength={8} maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby="share-password-help" />
                  <span id="share-password-help" className="mt-1 block text-[12px] text-ink-3">
                    At least 8 characters. Learners enter it before the course opens. Send it separately from the link.
                  </span>
                </label>
              </div>
              <PublishLanguages courseLocale={courseLocale} value={langs} onChange={setLangs} translations={translations} />
              <button
                className="btn-primary"
                disabled={busy === "new"}
                onClick={async () => {
                  const r = await createShareLinkAction(courseId, { guestbook: book, expectedAudience: audience ? Number(audience) : null, expiresAt: expires ? endOfDay(expires) : null, ...(password && { password }), ...(langs.length && { languages: langs }) });
                  if (r.ok && r.data) {
                    await navigator.clipboard.writeText(r.data.url).catch(() => undefined);
                    setNote({ text: "Share link created and copied." });
                    setAudience("");
                    setExpires("");
                    setPassword("");
                    await reload();
                  } else if (!r.ok) setNote({ text: r.error, error: true });
                }}
              >
                <Link2 size={15} /> Create share link
              </button>
            </section>
          )}

          <p role="status" aria-live="polite" className={`min-h-5 text-sm ${note?.error ? "text-red-700" : "text-ink-2"}`}>
            {note?.text}
          </p>

          <section aria-labelledby="share-list" className="space-y-2">
            <h3 id="share-list" className={label}>
              Share links for this course
            </h3>
            {links === null ? (
              <p className="text-sm text-ink-3">Loading…</p>
            ) : links.length === 0 ? (
              <p className="rounded-xl bg-canvas px-4 py-6 text-center text-sm text-ink-3">No share links yet.</p>
            ) : (
              <ul className="space-y-2">
                {links.map((l) => {
                  const finished = l.stats ? l.stats.completed + l.stats.passed + l.stats.failed : 0;
                  const learners = l.stats?.sessions ?? 0;
                  return (
                    <li key={l.id} className="space-y-2 rounded-xl border border-line p-3" aria-label={l.title}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-mono text-[12.5px]" title={l.url}>
                          {l.url}
                        </span>
                        <span className={`rounded px-1.5 py-0.5 text-[11.5px] font-semibold ${l.status === "live" ? "bg-emerald-100 text-emerald-900" : "bg-canvas text-ink-2"}`}>{l.status === "live" ? "Live" : l.status === "expired" ? "Expired" : "Turned off"}</span>
                      </div>
                      <p className="text-[12.5px] text-ink-2">
                        Version {l.version} · {l.guestbook === "off" ? "no guestbook" : l.guestbook === "name" ? "asks for a name" : "asks for name and email"}
                        {l.expiresAt && ` · expires ${new Date(l.expiresAt).toLocaleDateString()}`}
                        {l.hasPassword && " · password"}
                        <br />
                        {l.views} view{l.views === 1 ? "" : "s"} · {learners} learner{learners === 1 ? "" : "s"} · {finished} finished
                        {l.expectedAudience ? ` of ${l.expectedAudience} expected (${pct(Math.min(1, finished / l.expectedAudience))})` : ""}
                        {l.stats?.avgScore != null && ` · average score ${l.stats.avgScore}%`}
                      </p>
                      {!readOnly && l.status !== "off" && (
                        <PackageLanguages courseLocale={courseLocale} languages={l.languages} translations={translations} busy={busy === l.id} onPublish={(x) => run(l.id, () => publishShareLinkAction(l.id, x), `Published. Learners get version ${l.version + 1} next time they open the link.`)} />
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        <button className={small} onClick={() => copy(l)} disabled={l.status !== "live"}>
                          {copied === l.id ? <Check size={13} /> : <Copy size={13} />} Copy link
                        </button>
                        <a className={small} href={l.url} target="_blank" rel="noopener">
                          <ExternalLink size={13} /> Open<span className="sr-only"> (opens in a new tab)</span>
                        </a>
                        <Link className={small} href={`/courses/${courseId}/shares/${l.id}`}>
                          <BarChart3 size={13} /> Results
                        </Link>
                        {!readOnly && l.status !== "off" && (
                          <>
                            <button className={small} disabled={busy === l.id} onClick={() => run(l.id, () => publishShareLinkAction(l.id), `Published. Learners get version ${l.version + 1} next time they open the link.`)}>
                              <Upload size={13} /> Publish update
                            </button>
                            <button className={small} aria-expanded={editing === l.id} onClick={() => setEditing(editing === l.id ? null : l.id)}>
                              Settings
                            </button>
                            <button className={`${small} text-red-700`} disabled={busy === l.id} onClick={() => run(l.id, () => turnOffShareLinkAction(l.id), "Turned off. People who open the link see that the course was withdrawn.")}>
                              Turn off
                            </button>
                          </>
                        )}
                        {!readOnly && (
                          <button className={`${small} text-red-700`} aria-expanded={deleting === l.id} onClick={() => setDeleting(deleting === l.id ? null : l.id)}>
                            Delete…
                          </button>
                        )}
                      </div>
                      {editing === l.id && <ShareSettings link={l} busy={busy === l.id} onSave={(o) => run(l.id, () => updateShareLinkAction(l.id, o), "Saved.").then((ok) => ok && setEditing(null))} />}
                      {deleting === l.id && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-3 text-[13px] text-red-900">
                          <span className="flex-1">Delete this link and everything it collected: progress, names and emails, survey answers. This can't be undone.</span>
                          <button className="btn-primary h-8 bg-red-700 px-3 text-[12.5px]" disabled={busy === l.id} onClick={() => run(l.id, () => deleteShareLinkAction(l.id), "Deleted the link and its results.").then(() => setDeleting(null))}>
                            Delete for good
                          </button>
                          <button className="btn-ghost h-8 px-2 text-[12.5px]" onClick={() => setDeleting(null)}>
                            Cancel
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </motion.div>
    </motion.div>
  );
}

function ShareSettings({ link, busy, onSave }: { link: ShareLinkRow; busy: boolean; onSave: (o: { guestbook: Guestbook; expectedAudience: number | null; expiresAt: string | null; notifyUpdates: boolean; resetOnUpdate: boolean; password?: string | null }) => void }) {
  const [password, setPassword] = useState("");
  const [removePw, setRemovePw] = useState(false);
  const [book, setBook] = useState<Guestbook>(link.guestbook);
  const [audience, setAudience] = useState(link.expectedAudience ? String(link.expectedAudience) : "");
  const [expires, setExpires] = useState(day(link.expiresAt));
  const [notify, setNotify] = useState(link.notifyUpdates);
  const [reset, setReset] = useState(link.resetOnUpdate);
  const id = (k: string) => `${k}-${link.id}`;
  return (
    <form
      className="grid grid-cols-1 gap-3 rounded-lg border border-line p-3 text-[13px] sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ guestbook: book, expectedAudience: audience ? Number(audience) : null, expiresAt: expires ? endOfDay(expires) : null, notifyUpdates: notify, resetOnUpdate: reset, ...(removePw ? { password: null } : password ? { password } : {}) });
      }}
    >
      <label className="block">
        <span className="mb-1 block font-semibold text-ink-2">Guestbook</span>
        <select className="field h-9" id={id("book")} value={book} onChange={(e) => setBook(e.target.value as Guestbook)}>
          {BOOKS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block font-semibold text-ink-2">Expected audience</span>
        <input className="field h-9" type="number" min={1} value={audience} onChange={(e) => setAudience(e.target.value)} />
      </label>
      <label className="block">
        <span className="mb-1 block font-semibold text-ink-2">Expires</span>
        <input className="field h-9" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
      </label>
      <div className="space-y-1.5 self-end">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Tell returning learners about updates
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={reset} onChange={(e) => setReset(e.target.checked)} /> Start them again after an update
        </label>
      </div>
      <div className="block sm:col-span-2">
        <label className="block" htmlFor={id("pw")}>
          <span className="mb-1 block font-semibold text-ink-2">{link.hasPassword ? "New password" : "Password"}</span>
        </label>
        <input className="field h-9" id={id("pw")} type="text" autoComplete="off" spellCheck={false} minLength={8} maxLength={200} disabled={removePw} value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby={id("pw-help")} />
        <span id={id("pw-help")} className="mt-1 block text-[12px] text-ink-3">
          {link.hasPassword ? "This link has a password. Leave this empty to keep it. A new one is at least 8 characters, and changing it signs out everyone who entered the old one." : "Optional, at least 8 characters: learners enter it before the course opens."}
        </span>
        {link.hasPassword && (
          <label className="mt-1.5 flex items-center gap-2">
            <input type="checkbox" checked={removePw} onChange={(e) => setRemovePw(e.target.checked)} /> Remove the password
          </label>
        )}
      </div>
      <div className="sm:col-span-2">
        <button className="btn-primary h-8 px-3 text-[12.5px]" disabled={busy}>
          Save settings
        </button>
      </div>
    </form>
  );
}
