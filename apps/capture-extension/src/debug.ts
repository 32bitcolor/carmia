/**
 * Verbose logging (Settings → Help → Save a debug bundle). After the next capture the worker gathers a debug bundle:
 * - page.mhtml: the page as Chrome saves it (only with the optional "pageCapture" permission);
 * - capture.html: what the serializer produced, before files were swapped for Carmia's copies;
 * - log.json: the steps of that capture (frames stitched or timed out, files and how each was fetched,
 *   page-patch statistics, timings);
 * - resources.json: every file the tab loaded during the session.
 * It then opens a page that downloads the bundle as a zip, and turns verbose logging off.
 */
import { putBundle } from "./debug-store";
import { resourceLog } from "./resources";
import { setSettings } from "./settings";

export class CaptureLog {
  private readonly start = Date.now();
  readonly lines: { t: number; step: string; detail?: unknown }[] = [];
  add(step: string, detail?: unknown) {
    this.lines.push({ t: Date.now() - this.start, step, detail });
  }
}

const enc = (s: string) => new TextEncoder().encode(s);

export async function writeDebugBundle(tabId: number, rawHtml: string, log: CaptureLog) {
  const files: Record<string, Uint8Array> = {
    "capture.html": enc(rawHtml),
    "log.json": enc(JSON.stringify(log.lines, null, 2)),
    "resources.json": enc(JSON.stringify(resourceLog(), null, 2)),
  };
  if (await chrome.permissions.contains({ permissions: ["pageCapture"] }).catch(() => false)) {
    try {
      const blob = await chrome.pageCapture.saveAsMHTML({ tabId });
      if (blob) files["page.mhtml"] = new Uint8Array(await blob.arrayBuffer());
    } catch (e) {
      files["page.mhtml.error.txt"] = enc(String(e));
    }
  } else files["page.mhtml.skipped.txt"] = enc("Allow the optional \"Read and change page data\" permission (pageCapture) to include an MHTML copy of the page.");
  await putBundle(files);
  await setSettings({ verbose: false });
  await chrome.tabs.create({ url: chrome.runtime.getURL("debug.html"), active: true });
}
