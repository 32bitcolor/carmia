"use client";

import { Check, Copy, Download, ExternalLink, FileUp, Loader2, Settings2, Trash2, Upload, X } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

const ACCEPT = ".mp4,.webm,.pdf,.png,.jpg,.jpeg,.webp,.gif";

/** Bigger files than this go up in chunks (one request is capped at 100 MB by Cloudflare). */
const DIRECT_MAX = 95 * 1024 * 1024;

type Sent = Record<string, unknown> & { error?: string; received?: number };

/** Send a body with XHR, reporting progress (fetch can't report upload progress). Rejects with the JSON error; a 409 resolves. */
function send(method: string, url: string, body: Blob | null, onProgress: (p: number) => void, type = "application/octet-stream"): Promise<Sent> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open(method, url);
    if (body) x.setRequestHeader("content-type", type);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => {
      const d = (() => {
        try {
          return JSON.parse(x.responseText) as Sent;
        } catch {
          return {} as Sent;
        }
      })();
      if ((x.status >= 200 && x.status < 300) || x.status === 409) resolve(d);
      else reject(Object.assign(new Error(d.error ?? (x.status === 413 ? "That file is too large." : "The upload failed.")), { status: x.status }));
    };
    x.onerror = () => reject(Object.assign(new Error("The upload was interrupted. Check your connection and try again."), { status: 0 }));
    x.send(body);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Upload a file to `url` (which takes ?name=…). Up to 95 MB it's the raw body; bigger files go in chunks to
 * /api/file-reviews/uploads, resuming after a dropped connection from what the server has, then `url` takes them by id.
 */
async function upload(url: string, file: File, onProgress: (p: number) => void): Promise<Record<string, unknown>> {
  if (file.size <= DIRECT_MAX) return send("POST", url, file, onProgress, file.type || "application/octet-stream");
  const r = await fetch("/api/file-reviews/uploads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size }) });
  const start = (await r.json().catch(() => ({}))) as { id?: string; chunkBytes?: number; error?: string };
  if (!r.ok || !start.id || !start.chunkBytes) throw new Error(start.error ?? "The upload couldn't start.");
  const { id, chunkBytes } = start;
  let offset = 0;
  let tries = 0;
  while (offset < file.size) {
    const end = Math.min(offset + chunkBytes, file.size);
    const at = offset;
    try {
      const d = await send("PUT", `/api/file-reviews/uploads/${id}?offset=${at}`, file.slice(at, end), (p) => onProgress((at + p * (end - at)) / file.size));
      if (typeof d.received !== "number") throw new Error(d.error ?? "The upload failed.");
      offset = d.received;
      tries = 0;
    } catch (e) {
      // A dropped connection: wait and send the same chunk again (the server answers with where it really is).
      if ((e as { status?: number }).status !== 0 || ++tries > 5) {
        void fetch(`/api/file-reviews/uploads/${id}`, { method: "DELETE" });
        throw e;
      }
      await sleep(1000 * tries);
    }
  }
  onProgress(1);
  return send("POST", `${url}${url.includes("?") ? "&" : "?"}upload=${id}`, null, () => {});
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div role="dialog" aria-modal="true" aria-labelledby="frd-title" initial={{ y: 16, scale: 0.98 }} animate={{ y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 420, damping: 34 }} className="max-h-[90vh] w-[min(520px,100%)] overflow-y-auto rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 id="frd-title" className="text-[16px] font-bold">
            {title}
          </h2>
          <button type="button" className="btn-ghost h-8 px-2" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </motion.div>
    </motion.div>
  );
}

const EXPIRY = [
  { v: "", label: "Never" },
  { v: "7", label: "In 7 days" },
  { v: "14", label: "In 14 days" },
  { v: "30", label: "In 30 days" },
  { v: "90", label: "In 90 days" },
];

/** In review → "Review a file": upload a video, PDF or image and get a review link. */
export function ShareFileButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  return (
    <>
      <button type="button" className="btn-primary h-9" onClick={() => setOpen(true)}>
        <FileUp size={15} /> Review a file
      </button>
      {open && (
        <Modal title="Share a file for review" onClose={() => progress === null && (setOpen(false), setFile(null), setError(""))}>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!file) return;
              const f = new FormData(e.currentTarget);
              const q = new URLSearchParams({ name: file.name });
              for (const k of ["title", "password", "expiresDays"]) if (f.get(k)) q.set(k, String(f.get(k)));
              setError("");
              setProgress(0);
              try {
                const d = await upload(`/api/file-reviews?${q}`, file, setProgress);
                router.push(`/review/files/${d.id}`);
              } catch (err) {
                setError(err instanceof Error ? err.message : "The upload failed.");
                setProgress(null);
              }
            }}
          >
            <p className="text-sm text-ink-2">Reviewers open a link (no account needed) and comment at a moment in a video, or pinned to a spot on a PDF page or an image. Upload new versions to the same link as you make changes.</p>
            <div>
              <label className="label" htmlFor="fr-file">
                File
              </label>
              <input id="fr-file" type="file" accept={ACCEPT} required className="field h-auto py-2 text-[13px]" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <p className="mt-1 text-[12px] text-ink-3">MP4 or WebM video up to 1 GB, PDF up to 200 MB, PNG, JPEG, WebP or GIF image up to 20 MB.</p>
            </div>
            <div>
              <label className="label" htmlFor="fr-title">
                Title <span className="font-normal text-ink-3">(optional)</span>
              </label>
              <input id="fr-title" name="title" className="field" placeholder={file ? file.name.replace(/\.[^.]+$/, "") : "The file's name"} maxLength={120} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="fr-pass">
                  Password <span className="font-normal text-ink-3">(optional)</span>
                </label>
                <input id="fr-pass" name="password" type="password" className="field" autoComplete="new-password" />
              </div>
              <div>
                <label className="label" htmlFor="fr-exp">
                  Link expires
                </label>
                <select id="fr-exp" name="expiresDays" className="field">
                  {EXPIRY.map((o) => (
                    <option key={o.v} value={o.v}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {error && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              {progress !== null && (
                <span role="status" className="text-[12.5px] text-ink-3">
                  Uploading… {Math.round(progress * 100)}%
                </span>
              )}
              <button className="btn-primary" disabled={!file || progress !== null}>
                {progress !== null ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} Share for review
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export interface ManagedReview {
  id: string;
  title: string;
  kind: "video" | "pdf" | "image";
  url: string;
  hasPassword: boolean;
  expiresAt: string | null;
  revoked: boolean;
  commentsOff: boolean;
  canManage: boolean;
}

/** The studio page's toolbar: copy the link, upload a new version, export comments, settings. */
export function FileReviewToolbar({ fr }: { fr: ManagedReview }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const accept = fr.kind === "video" ? ".mp4,.webm" : fr.kind === "pdf" ? ".pdf" : ".png,.jpg,.jpeg,.webp,.gif";
  return (
    <>
      {error && (
        <span role="alert" className="text-[12px] text-red-700">
          {error}
        </span>
      )}
      {progress !== null && (
        <span role="status" className="text-[12px] text-ink-3">
          Uploading… {Math.round(progress * 100)}%
        </span>
      )}
      <button
        type="button"
        className="btn-ghost h-8 border border-line text-[12.5px]"
        onClick={async () => {
          await navigator.clipboard.writeText(fr.url).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy link"}
      </button>
      <a className="btn-ghost h-8 border border-line px-2 text-[12.5px]" href={fr.url} target="_blank" rel="noreferrer" aria-label="Open as a reviewer" title="Open as a reviewer">
        <ExternalLink size={14} />
      </a>
      {fr.canManage && (
        <>
          <input
            ref={input}
            type="file"
            accept={accept}
            className="hidden"
            aria-label="New version file"
            data-testid="new-version"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setError("");
              setProgress(0);
              try {
                await upload(`/api/file-reviews/${fr.id}/versions?name=${encodeURIComponent(file.name)}`, file, setProgress);
                router.refresh();
              } catch (err) {
                setError(err instanceof Error ? err.message : "The upload failed.");
              } finally {
                setProgress(null);
              }
            }}
          />
          <button type="button" className="btn-ghost h-8 border border-line text-[12.5px]" disabled={progress !== null} onClick={() => input.current?.click()}>
            <Upload size={14} /> New version
          </button>
        </>
      )}
      <a className="btn-ghost h-8 border border-line px-2 text-[12.5px]" href={`/api/file-reviews/${fr.id}/export`} aria-label="Export comments (CSV)" title="Export comments (CSV)">
        <Download size={14} />
      </a>
      {fr.canManage && (
        <button type="button" className="btn-ghost h-8 border border-line px-2 text-[12.5px]" aria-label="Review settings" title="Review settings" onClick={() => setSettings(true)}>
          <Settings2 size={14} />
        </button>
      )}
      {settings && <SettingsDialog fr={fr} onClose={() => setSettings(false)} />}
    </>
  );
}

function SettingsDialog({ fr, onClose }: { fr: ManagedReview; onClose: () => void }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const patch = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    const r = await fetch(`/api/file-reviews/${fr.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) return setError((await r.json().catch(() => ({}))).error ?? "Something went wrong."), false;
    router.refresh();
    return true;
  };
  return (
    <Modal title="Review settings" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const body: Record<string, unknown> = { title: String(f.get("title") ?? ""), commentsOff: f.get("comments") !== "on", on: f.get("on") === "on" };
          const pass = String(f.get("password") ?? "");
          if (f.get("removePassword") === "on") body.password = null;
          else if (pass) body.password = pass;
          const exp = String(f.get("expiresDays") ?? "keep");
          if (exp !== "keep") body.expiresDays = exp ? Number(exp) : null;
          if (await patch(body)) onClose();
        }}
      >
        <div>
          <label className="label" htmlFor="fs-title">
            Title
          </label>
          <input id="fs-title" name="title" className="field" defaultValue={fr.title} maxLength={120} required />
        </div>
        <div>
          <label className="label" htmlFor="fs-pass">
            {fr.hasPassword ? "New password" : "Password"} <span className="font-normal text-ink-3">(optional)</span>
          </label>
          <input id="fs-pass" name="password" type="password" className="field" autoComplete="new-password" placeholder={fr.hasPassword ? "Leave blank to keep the current one" : ""} />
          {fr.hasPassword && (
            <label className="mt-1.5 flex items-center gap-2 text-[13px] text-ink-2">
              <input type="checkbox" name="removePassword" /> Remove the password
            </label>
          )}
        </div>
        <div>
          <label className="label" htmlFor="fs-exp">
            Link expires
          </label>
          <select id="fs-exp" name="expiresDays" className="field" defaultValue="keep">
            <option value="keep">{fr.expiresAt ? `Keep: ${new Date(fr.expiresAt).toLocaleDateString()}` : "Keep: never"}</option>
            {EXPIRY.map((o) => (
              <option key={o.v} value={o.v}>
                {o.v ? `${o.label} from today` : o.label}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="comments" defaultChecked={!fr.commentsOff} /> Reviewers can comment
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="on" defaultChecked={!fr.revoked} /> The link works (turn off to stop anyone opening it)
        </label>
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex items-center justify-between gap-2 border-t border-line pt-4">
          {confirmDelete ? (
            <span className="flex items-center gap-2 text-[13px]">
              Delete it and all its comments?
              <button
                type="button"
                className="btn-ghost h-8 text-red-700 hover:bg-red-50"
                onClick={async () => {
                  const r = await fetch(`/api/file-reviews/${fr.id}`, { method: "DELETE" });
                  if (r.ok) router.push("/review");
                  else setError((await r.json().catch(() => ({}))).error ?? "Couldn't delete it.");
                }}
              >
                Delete
              </button>
              <button type="button" className="btn-ghost h-8" onClick={() => setConfirmDelete(false)}>
                Keep
              </button>
            </span>
          ) : (
            <button type="button" className="btn-ghost h-8 text-red-700 hover:bg-red-50" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={14} /> Delete…
            </button>
          )}
          <button className="btn-primary" disabled={busy}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}
