"use client";

import { useState } from "react";
import Link from "next/link";
import { Camera, Loader2 } from "lucide-react";
import { captureLiveAction } from "@/app/captures/connections/actions";

const NEW = "new";

/** In the live view: save what it shows now as a screen in a collection. An open menu or dialog is captured too. */
export function LiveCapture({ liveId, appName, collections, collectionId }: { liveId: string; appName: string; collections: { id: string; name: string }[]; collectionId?: string }) {
  const [list, setList] = useState(collections);
  const [to, setTo] = useState(collectionId && collections.some((c) => c.id === collectionId) ? collectionId : (collections[0]?.id ?? NEW));
  const [newName, setNewName] = useState(`${appName} screens`);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [taken, setTaken] = useState<{ id: string; name: string; url: string; missing: number }[]>([]);

  async function capture() {
    setBusy(true);
    setError("");
    const r = await captureLiveAction(liveId, { ...(to === NEW ? { newCollection: newName } : { collectionId: to }), name }).catch(() => ({ error: "That capture didn't work. Try again." }) as Awaited<ReturnType<typeof captureLiveAction>>);
    setBusy(false);
    if (r.error || !r.id) return setError(r.error ?? "That capture didn't work. Try again.");
    if (to === NEW) {
      setList((l) => [{ id: r.collectionId!, name: newName.trim() }, ...l]);
      setTo(r.collectionId!);
    }
    setTaken((t) => [{ id: r.id!, name: r.name!, url: r.url!, missing: r.missing ?? 0 }, ...t]);
    setName("");
  }

  return (
    <div className="space-y-2 rounded-lg border border-line bg-white p-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 text-[12.5px] font-medium">
          Save to
          <select className="field mt-0.5 h-9" value={to} onChange={(e) => setTo(e.target.value)}>
            {list.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value={NEW}>New collection…</option>
          </select>
        </label>
        {to === NEW && (
          <label className="min-w-40 flex-1 text-[12.5px] font-medium">
            New collection&apos;s name
            <input className="field mt-0.5 h-9" value={newName} maxLength={200} onChange={(e) => setNewName(e.target.value)} />
          </label>
        )}
        <label className="min-w-40 flex-1 text-[12.5px] font-medium">
          Screen name <span className="font-normal text-ink-3">(optional)</span>
          <input className="field mt-0.5 h-9" value={name} maxLength={200} placeholder="The page's title" onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="button" className="btn-primary h-9" onClick={capture} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Camera className="size-4" aria-hidden="true" />}
          {busy ? "Capturing…" : "Capture this screen"}
        </button>
      </div>
      <p className="text-[12.5px] text-ink-3">Captures exactly what the view shows, including an open menu or dialog. Check it for names and data you don&apos;t want in a course.</p>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {taken.length > 0 && (
        <ul role="status" className="space-y-1 text-[13px]" aria-label="Captured just now">
          {taken.map((t) => (
            <li key={t.id}>
              Captured{" "}
              <Link href={t.url} target="_blank" className="font-semibold underline underline-offset-2">
                {t.name}
              </Link>
              {t.missing > 0 && <span className="text-amber-800"> ({t.missing} file{t.missing === 1 ? "" : "s"} couldn&apos;t be copied: check how it looks)</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
