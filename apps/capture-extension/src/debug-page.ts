/** Downloads the debug bundle the worker left after a verbose capture, as a zip. */
import { zipSync } from "fflate";
import { takeBundle } from "./debug-store";

const out = document.getElementById("status")!;
void takeBundle().then((b) => {
  if (!b) return void (out.textContent = "There's no debug bundle to download. Turn on “Save a debug bundle” (Settings, Help), then capture a screen.");
  const zip = zipSync(b, { level: 6 });
  const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `carmia-capture-debug-${new Date().toISOString().replace(/[:.]/g, "-")}.zip`;
  a.textContent = "Download the debug bundle again";
  document.body.appendChild(a);
  a.click();
  out.textContent = `Downloaded a debug bundle (${Object.keys(b).sort().join(", ")}). It holds the captured page: share it only with people who may see that screen. Verbose logging is off again.`;
});
