"use client";

import { FileUp, Globe, Loader2, Plus, Sparkles, Type, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createBlankKitAction } from "@/app/brand/actions";

type Tab = "url" | "file" | "paste" | "blank";

const TABS: { id: Tab; label: string; icon: typeof Globe; hint: string }[] = [
  { id: "url", label: "Website", icon: Globe, hint: "We open the site, read its colours, fonts and logo, and check every colour for contrast." },
  { id: "file", label: "Upload", icon: FileUp, hint: "A Claude or ChatGPT design-skill package (.zip with SKILL.md), design tokens (.json), CSS variables, or a Tailwind config." },
  { id: "paste", label: "Paste", icon: Type, hint: "Paste brand guidelines (Markdown), a SKILL.md, design-token JSON or CSS variables." },
  { id: "blank", label: "Start blank", icon: Plus, hint: "Set up the colours and fonts yourself." },
];

const STEPS = ["Opening the website", "Reading colours and buttons", "Finding fonts and the logo", "Checking contrast"];

export function ImportKitDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn-primary" onClick={() => setOpen(true)}>
        <Sparkles size={16} /> New brand kit
      </button>
      <AnimatePresence>{open && <Dialog onClose={() => setOpen(false)} />}</AnimatePresence>
    </>
  );
}

function Dialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("url");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!busy || tab !== "url") return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1600);
    return () => clearInterval(t);
  }, [busy, tab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const submit = async () => {
    setError("");
    setBusy(true);
    setStep(0);
    try {
      let res: Response;
      if (tab === "file") {
        if (!file) throw new Error("Choose a file first.");
        res = await fetch(`/api/brand/import?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: file });
      } else {
        const body = tab === "url" ? { url, name } : { text, filename: /^\s*[{[]/.test(text) ? "tokens.json" : /--[\w-]+\s*:/.test(text) ? "theme.css" : "SKILL.md", name };
        res = await fetch("/api/brand/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      }
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Import failed.");
      router.push(`/brand/${d.id}?imported=1`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
      setBusy(false);
    }
  };

  const ready = tab === "url" ? url.trim().length > 3 : tab === "file" ? !!file : tab === "paste" ? text.trim().length > 10 : true;
  const current = TABS.find((t) => t.id === tab)!;

  return (
    <motion.div
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6 backdrop-blur-[2px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="kit-dialog-title"
        initial={{ y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 8, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="w-[min(600px,100%)] overflow-hidden rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 id="kit-dialog-title" className="text-[15px] font-semibold">
            New brand kit
          </h2>
          <button aria-label="Close" className="btn-ghost h-8 px-2" onClick={onClose} disabled={busy}>
            <X size={17} />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div role="tablist" aria-label="Import from" className="grid grid-cols-4 gap-1 rounded-xl bg-canvas p-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                disabled={busy}
                onClick={() => (setTab(t.id), setError(""))}
                className={`relative flex h-9 items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold transition ${tab === t.id ? "text-ink" : "text-ink-3 hover:text-ink-2"}`}
              >
                {tab === t.id && <motion.span layoutId="kit-tab" className="absolute inset-0 rounded-lg bg-white shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                <t.icon size={14} className="relative" />
                <span className="relative">{t.label}</span>
              </button>
            ))}
          </div>
          <p className="text-[13px] text-ink-2">{current.hint}</p>

          {tab === "url" && (
            <div>
              <label className="label" htmlFor="kit-url">
                Website address
              </label>
              <input id="kit-url" autoFocus className="field" placeholder="example.com" value={url} disabled={busy} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ready && !busy && submit()} />
            </div>
          )}
          {tab === "file" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
              onDragOver={(e) => (e.preventDefault(), setDrag(true))}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                const f = e.dataTransfer.files[0];
                if (f) setFile(f);
              }}
              className={`grid w-full place-items-center gap-1 rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${drag ? "border-accent bg-accent/5" : "border-line hover:border-ink-3/40"}`}
            >
              <FileUp size={22} className="text-ink-3" />
              <span className="text-sm font-semibold">{file ? file.name : "Drop a file here, or click to choose"}</span>
              <span className="text-[12px] text-ink-3">.zip · .json · .css · .md · tailwind.config.js</span>
              <input ref={fileInput} type="file" hidden accept=".zip,.json,.css,.md,.txt,.js,.cjs,.mjs,.ts" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </button>
          )}
          {tab === "paste" && (
            <div>
              <label className="label" htmlFor="kit-text">
                Brand guidelines or tokens
              </label>
              <textarea id="kit-text" autoFocus className="field h-48 resize-none py-2 font-mono text-[12.5px]" placeholder={"# Acme brand\n\n- Primary: #0B5FFF\n- Headings: Manrope\n- Body: Inter"} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} />
            </div>
          )}
          {tab === "blank" ? (
            <form action={createBlankKitAction} className="space-y-4">
              <div>
                <label className="label" htmlFor="kit-name-blank">
                  Brand name
                </label>
                <input id="kit-name-blank" name="name" autoFocus className="field" placeholder="Acme" />
              </div>
              <div className="flex justify-end">
                <button className="btn-primary">Create kit</button>
              </div>
            </form>
          ) : (
            <>
              {tab !== "url" && (
                <div>
                  <label className="label" htmlFor="kit-name">
                    Name <span className="font-normal text-ink-3">(optional: detected otherwise)</span>
                  </label>
                  <input id="kit-name" className="field" value={name} disabled={busy} onChange={(e) => setName(e.target.value)} />
                </div>
              )}
              {error && (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </p>
              )}
              <div className="flex items-center justify-between gap-3">
                <p className="text-[13px] text-ink-3" aria-live="polite">
                  {busy && (
                    <span className="inline-flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin" /> {tab === "url" ? `${STEPS[step]}…` : "Reading and fetching fonts…"}
                    </span>
                  )}
                </p>
                <button className="btn-primary" disabled={!ready || busy} onClick={submit}>
                  {busy ? "Importing…" : "Import"}
                </button>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
