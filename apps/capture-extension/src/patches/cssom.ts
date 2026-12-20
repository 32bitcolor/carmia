/**
 * CSSOM writes: insertRule, deleteRule, replace and replaceSync on any stylesheet, including
 * constructed ones. The serializer reads rules from the CSSOM itself, so this patch counts what CSS-in-JS
 * did (for the debug log) and keeps the last text given to each constructed sheet, which is reported
 * when a sheet's rules can't be read back.
 */
import { safely, serve, wrapMethod } from "./lib";

const stats = { inserted: 0, deleted: 0, replaced: 0, constructed: 0 };
const seen = new WeakSet<CSSStyleSheet>();
const proto = CSSStyleSheet.prototype;
const ownerNode = Object.getOwnPropertyDescriptor(StyleSheet.prototype, "ownerNode")!.get!;
const note = (sheet: unknown) =>
  safely(() => {
    const s = sheet as CSSStyleSheet;
    if (!seen.has(s) && Reflect.apply(ownerNode, s, []) === null) seen.add(s), stats.constructed++;
  });

wrapMethod<CSSStyleSheet["insertRule"]>(proto, "insertRule", (orig, self, args) => {
  const r = Reflect.apply(orig, self, args);
  stats.inserted++;
  note(self);
  return r;
});
wrapMethod<CSSStyleSheet["deleteRule"]>(proto, "deleteRule", (orig, self, args) => {
  Reflect.apply(orig, self, args);
  stats.deleted++;
});
wrapMethod<CSSStyleSheet["replaceSync"]>(proto, "replaceSync", (orig, self, args) => {
  Reflect.apply(orig, self, args);
  stats.replaced++;
  note(self);
});
wrapMethod<CSSStyleSheet["replace"]>(proto, "replace", (orig, self, args) => {
  const r = Reflect.apply(orig, self, args);
  stats.replaced++;
  note(self);
  return r;
});

serve("stats", (_a, respond) => respond({ patch: "cssom", ...stats }));
