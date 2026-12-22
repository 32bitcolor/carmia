"use client";

import { Check, Loader2, ScanSearch } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { discoverPagesAction, startCrawlAction, type CrawlForm } from "@/app/capture-actions";
import type { FoundPage } from "@/lib/capture";
import { Modal } from "../library/Modal";

const field = "field h-9 text-[13.5px]";
const label = "mb-1 block text-[12.5px] font-semibold text-ink-2";
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

/**
 * Capture every page of an app (organization owners). Find pages first to choose which to capture,
 * or capture everything straight away; either way it runs in the background with a report.
 */
export function CrawlDialog({ profiles, onClose }: { profiles: { id: string; name: string }[]; onClose: () => void }) {
  const router = useRouter();
  const [profileId, setProfileId] = useState(profiles[0]?.id ?? "");
  const [maxPages, setMaxPages] = useState(150);
  const [maxDepth, setMaxDepth] = useState(3);
  const [exclude, setExclude] = useState("");
  const [size, setSize] = useState("1440x900");
  const [scale, setScale] = useState(2);
  const [refresh, setRefresh] = useState(true);
  const [busy, setBusy] = useState<"find" | "start" | null>(null);
  const [error, setError] = useState("");
  const [shot, setShot] = useState<string | undefined>();
  const [found, setFound] = useState<{ pages: FoundPage[]; truncated: boolean; skipped: number } | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [w, h] = size.split("x").map(Number);
  const form = (): CrawlForm => ({ profileId, maxPages, maxDepth, exclude: lines(exclude), width: w, height: h, scale, refreshExisting: refresh });

  const find = async () => {
    setBusy("find");
    setError("");
    setShot(undefined);
    const r = await discoverPagesAction(form());
    setBusy(null);
    if (!r.ok) return (setError(r.error), setShot(r.screenshot));
    setFound(r.data!);
    setChosen(new Set(r.data!.pages.filter((p) => refresh || !p.captured).map((p) => p.url)));
  };
  const start = async () => {
    setBusy("start");
    setError("");
    const r = await startCrawlAction({ ...form(), ...(found && { urls: found.pages.filter((p) => chosen.has(p.url)).map((p) => ({ url: p.url, name: p.name })) }) });
    if (!r.ok) return (setBusy(null), setError(r.error));
    router.push(`/images/runs/${r.data!.runId}`);
  };
  const toggle = (url: string) =>
    setChosen((s) => {
      const n = new Set(s);
      if (n.has(url)) n.delete(url);
      else n.add(url);
      return n;
    });
  const fresh = found?.pages.filter((p) => !p.captured) ?? [];
  const selectable = found?.pages.filter((p) => refresh || !p.captured) ?? [];

  return (
    <Modal
      title="Capture every page"
      onClose={onClose}
      width={760}
      busy={!!busy}
      footer={
        <>
          <button type="button" className="btn-ghost h-9" onClick={onClose} disabled={!!busy}>
            Cancel
          </button>
          {!found && (
            <button type="button" className="btn-ghost h-9 border border-line bg-white px-3 text-[13.5px]" onClick={find} disabled={!!busy || !profileId}>
              {busy === "find" ? <Loader2 size={15} className="animate-spin" /> : <ScanSearch size={15} />} {busy === "find" ? "Finding pages…" : "Find pages first"}
            </button>
          )}
          <button type="button" className="btn-primary h-9 px-4 text-[13.5px]" onClick={start} disabled={!!busy || !profileId || (!!found && !chosen.size)}>
            {busy === "start" && <Loader2 size={15} className="animate-spin" />} {found ? `Capture ${chosen.size} page${chosen.size === 1 ? "" : "s"}` : "Find and capture all"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] leading-snug text-ink-2">
          Carmia signs in, follows the app&apos;s links from its start page and takes a screenshot of each page it finds, each with its own recipe so it can be refreshed later. It follows links only (never buttons), stays on the app&apos;s allowed domains, and doesn&apos;t open sign-out or data-changing links. Pages with ids (one user, one device…) are captured once, as an example. Pages that already have a screenshot are refreshed (or skipped, if you untick that below).
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="crawl-app">
              App
            </label>
            <select className={field} id="crawl-app" value={profileId} onChange={(e) => (setProfileId(e.target.value), setFound(null))}>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label} htmlFor="crawl-max">
                At most
              </label>
              <div className="flex items-center gap-1.5">
                <input className={field} id="crawl-max" type="number" min={1} max={500} value={maxPages} onChange={(e) => setMaxPages(Number(e.target.value))} />
                <span className="text-[12.5px] text-ink-3">pages</span>
              </div>
            </div>
            <div>
              <label className={label} htmlFor="crawl-depth">
                Clicks deep
              </label>
              <input className={field} id="crawl-depth" type="number" min={0} max={6} value={maxDepth} onChange={(e) => setMaxDepth(Number(e.target.value))} />
            </div>
          </div>
          <div>
            <label className={label} htmlFor="crawl-size">
              Window size
            </label>
            <select className={field} id="crawl-size" value={size} onChange={(e) => setSize(e.target.value)}>
              <option value="1280x800">1280 × 800</option>
              <option value="1440x900">1440 × 900</option>
              <option value="1920x1080">1920 × 1080</option>
            </select>
          </div>
          <div>
            <label className={label} htmlFor="crawl-scale">
              Sharpness
            </label>
            <select className={field} id="crawl-scale" value={scale} onChange={(e) => setScale(Number(e.target.value))}>
              <option value={1}>1x (smaller files)</option>
              <option value={2}>2x (sharp on high-resolution screens)</option>
            </select>
          </div>
          <label className="flex items-start gap-2.5 text-[13px] sm:col-span-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={refresh}
              onChange={(e) => {
                setRefresh(e.target.checked);
                if (found) setChosen(new Set(found.pages.filter((p) => e.target.checked || !p.captured).map((p) => p.url)));
              }}
            />
            <span>
              <span className="font-medium">Also refresh pages that already have a screenshot</span>
              <span className="block text-[12px] text-ink-3">They&apos;re captured again; any that changed get a new version, and courses using them are updated for review. Off: only pages without a screenshot are captured.</span>
            </span>
          </label>
          <div className="sm:col-span-2">
            <label className={label} htmlFor="crawl-exclude">
              Skip pages matching (one per line, optional)
            </label>
            <textarea className="field h-auto min-h-16 py-2 font-mono text-[12.5px]" id="crawl-exclude" value={exclude} onChange={(e) => setExclude(e.target.value)} placeholder={"*/reports/*\n#/billing"} aria-describedby="crawl-exclude-hint" />
            <p id="crawl-exclude-hint" className="mt-1 text-[12px] text-ink-3">
              Part of an address or a link&apos;s text; <code className="font-mono">*</code> matches anything.
            </p>
          </div>
        </div>

        {found && (
          <section aria-labelledby="crawl-found" className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 id="crawl-found" className="text-[13.5px] font-semibold">
                Found {found.pages.length} page{found.pages.length === 1 ? "" : "s"}
                {found.pages.length > fresh.length && ` (${found.pages.length - fresh.length} already captured)`}
              </h3>
              <div className="flex gap-1">
                <button type="button" className="btn-ghost h-7 px-2 text-[12.5px]" onClick={() => setChosen(new Set(selectable.map((p) => p.url)))}>
                  Select all
                </button>
                <button type="button" className="btn-ghost h-7 px-2 text-[12.5px]" onClick={() => setChosen(new Set())}>
                  Select none
                </button>
              </div>
            </div>
            {(found.truncated || found.skipped > 0) && (
              <p className="text-[12.5px] text-ink-3">
                {found.truncated && "Stopped at the page or time limit; capturing everything finds the rest in the background. "}
                {found.skipped > 0 && `${found.skipped} sign-out or data-changing link${found.skipped === 1 ? " was" : "s were"} not followed.`}
              </p>
            )}
            <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line" aria-label="Pages found">
              {found.pages.map((p) => (
                <li key={p.url}>
                  <label className={`flex items-start gap-3 px-3 py-2 text-[13px] ${p.captured && !refresh ? "text-ink-3" : ""}`}>
                    {p.captured && !refresh ? <Check size={15} className="mt-0.5 shrink-0" aria-hidden /> : <input type="checkbox" className="mt-0.5" checked={chosen.has(p.url)} onChange={() => toggle(p.url)} />}
                    <span className="min-w-0">
                      <span className="font-medium">{p.name}</span>
                      {p.captured && <span className="ml-1.5 text-[11.5px] font-normal text-ink-3">{refresh ? "has a screenshot: refresh it" : "already captured"}</span>}
                      <span className="block truncate font-mono text-[11.5px] text-ink-3">{p.url}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        )}
        {error && (
          <p role="alert" className="text-[13px] text-red-700">
            {error}
          </p>
        )}
        {shot && (
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shot} alt="Where sign-in stopped (fields blacked out)" className="w-full rounded-md border border-line" />
            <figcaption className="mt-1 text-[12px] text-ink-3">Where sign-in stopped. Every field is blacked out.</figcaption>
          </figure>
        )}
      </div>
    </Modal>
  );
}
