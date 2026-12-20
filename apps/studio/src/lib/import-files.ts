"use client";

import { zipSync } from "fflate";
import { isJunkPath, planFolder } from "./import-jobs";

/**
 * Turning what a person picked or dropped (files, folders, or both) into the files to import.
 * Folders are planned with planFolder: an unzipped Rise export (or a Markdown file with its pictures)
 * is zipped here first, so it reaches the server as one file.
 */

export interface Picked {
  file: File;
  /** Path inside a chosen or dropped folder ("Exports/Safety/index.html"), or just the name. */
  path: string;
}

/** The most files read out of folders at once. */
const FOLDER_MAX = 20_000;

/** Files from <input type="file" webkitdirectory> or a plain multi-select. */
export function fromInput(list: FileList | File[]): Picked[] {
  return [...list].map((file) => ({ file, path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name }));
}

type Entry = { isFile: boolean; isDirectory: boolean; name: string; fullPath: string; file?: (ok: (f: File) => void, err: (e: unknown) => void) => void; createReader?: () => { readEntries: (ok: (e: Entry[]) => void, err: (e: unknown) => void) => void } };

async function walk(entry: Entry, out: Picked[]): Promise<void> {
  if (out.length > FOLDER_MAX) return;
  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((ok, err) => entry.file!(ok, err));
    out.push({ file, path: entry.fullPath.replace(/^\//, "") });
  } else if (entry.isDirectory && entry.createReader) {
    const reader = entry.createReader();
    // readEntries returns at most 100 at a time: keep reading until it's empty.
    for (;;) {
      const batch = await new Promise<Entry[]>((ok, err) => reader.readEntries(ok, err));
      if (!batch.length) break;
      for (const e of batch) await walk(e, out);
    }
  }
}

/** Files and folders dropped on the page. */
export async function fromDrop(dt: DataTransfer): Promise<Picked[]> {
  const entries = [...dt.items].map((i) => (i.kind === "file" ? ((i as DataTransferItem & { webkitGetAsEntry?: () => Entry | null }).webkitGetAsEntry?.() ?? null) : null));
  if (!entries.some((e) => e?.isDirectory)) return fromInput(dt.files);
  const out: Picked[] = [];
  for (const e of entries) if (e) await walk(e, out);
  if (out.length > FOLDER_MAX) throw new Error(`That folder has more than ${FOLDER_MAX.toLocaleString("en-US")} files. Choose a smaller folder.`);
  return out;
}

/**
 * The files to send: loose files as they are; anything from folders planned (Rise export folders zipped).
 * `skipped` lists what wasn't a course file, so the status panel can say so.
 */
export async function prepare(picked: Picked[], onStep?: (text: string) => void): Promise<{ files: File[]; skipped: string[] }> {
  const loose = picked.filter((p) => !p.path.includes("/"));
  const nested = picked.filter((p) => p.path.includes("/"));
  const files: File[] = [];
  const skipped: string[] = [];
  for (const p of loose) {
    if (isJunkPath(p.path)) continue;
    // Files chosen one by one are sent even if unsupported: the panel then says why they can't be imported.
    files.push(p.file);
  }
  if (nested.length) {
    const byPath = new Map(nested.map((p) => [p.path.replace(/\\/g, "/"), p.file]));
    const plan = planFolder([...byPath.keys()]);
    for (const item of plan.items) {
      if (item.kind === "file") files.push(byPath.get(item.path)!);
      else {
        onStep?.(`Packing ${item.name}…`);
        const entries: Record<string, Uint8Array> = {};
        for (const p of item.paths) entries[p.slice(item.root.length)] = new Uint8Array(await byPath.get(p)!.arrayBuffer());
        // Stored, not compressed: export media is already compressed, and this is much faster.
        const zipped = zipSync(entries, { level: 0 });
        files.push(new File([zipped as BlobPart], item.name, { type: "application/zip" }));
      }
    }
    skipped.push(...plan.skipped);
  }
  return { files, skipped };
}
