/**
 * Popup window compatibility (an Advanced setting, off by default): window.open() with window features
 * (a size or position) opens a small popup window; this opens it as a normal tab instead, where the
 * capture bar follows it at a full size. noopener and noreferrer are kept.
 */
import { serve, wrapMethod } from "./lib";

let opened = 0;
wrapMethod<Window["open"]>(window, "open", (orig, self, args) => {
  const [url, target, features] = args as unknown as [string | URL | undefined, string | undefined, string | undefined];
  if (typeof features === "string" && features.trim()) {
    const keep = features.split(/[\s,]+/).filter((f) => /^(noopener|noreferrer)$/i.test(f.split("=")[0] ?? ""));
    opened++;
    return Reflect.apply(orig, self, [url, target, keep.join(",")]);
  }
  return Reflect.apply(orig, self, args);
});
serve("stats", (_a, respond) => respond({ patch: "popups", opened }));
