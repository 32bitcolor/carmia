/**
 * Shared by the page patches: scripts that run in the page's own JavaScript world at document_start,
 * before the app's code, while a capture session runs (see ../session-scripts.ts).
 *
 * Rules every patch follows:
 * - Invisible: built-ins are wrapped in Proxies that keep their name, length, prototype and property
 *   flags, and Function.prototype.toString reports the original native source for them. Nothing is
 *   added to any object the page can enumerate.
 * - Never break the app: every wrapper calls the original, and a patch's own bookkeeping can't throw
 *   into the page.
 * - Talk to the extension only through synchronous DOM events with private names (page.ts is the other end).
 */

/** Built-ins, saved before the app can change them. */
const R = Reflect;
const apply = R.apply;
const define = Object.defineProperty;
const getDesc = Object.getOwnPropertyDescriptor;
const getProto = Object.getPrototypeOf;
const addListener = EventTarget.prototype.addEventListener;
const dispatch = EventTarget.prototype.dispatchEvent;
const Custom = CustomEvent;
const parse = JSON.parse;
const stringify = JSON.stringify;
const fnToString = Function.prototype.toString;

export const REQ = "__cf_capture_req";
export const RES = "__cf_capture_res";

export interface Request {
  id: number;
  kind: string;
  arg?: unknown;
}

/** Wrappers and the native source each one reports. */
const natives = new WeakMap<object, string>();
{
  const desc = getDesc(Function.prototype, "toString")!;
  const proxy = new Proxy(fnToString, {
    apply(target, self, args) {
      const s = natives.get(self as object);
      return s !== undefined ? s : apply(target, self, args);
    },
  });
  natives.set(proxy, apply(fnToString, fnToString, []) as string);
  define(Function.prototype, "toString", { ...desc, value: proxy });
}

function cloak<T extends object>(original: T, handler: ProxyHandler<T>): T {
  const p = new Proxy(original, handler);
  try {
    natives.set(p, apply(fnToString, original, []) as string);
  } catch {
    /* not a function */
  }
  return p;
}

/** Find the object that owns a property (the prototype it's defined on). */
function owner(obj: object, name: PropertyKey): object | null {
  for (let o: object | null = obj; o; o = getProto(o)) if (getDesc(o, name)) return o;
  return null;
}

/**
 * Wrap a method: `around(original, self, args)` decides what to call. Keeps the property's flags.
 * Returns false when there's nothing to wrap.
 */
export function wrapMethod<F extends (...a: never[]) => unknown>(
  obj: object | undefined,
  name: string,
  around: (original: F, self: unknown, args: Parameters<F>) => ReturnType<F>,
): boolean {
  if (!obj) return false;
  const o = owner(obj, name);
  const desc = o && getDesc(o, name);
  if (!desc || typeof desc.value !== "function") return false;
  const original = desc.value as F;
  const proxy = cloak(original, {
    apply: (_t, self, args) => around(original, self, args as Parameters<F>),
  });
  define(o, name, { ...desc, value: proxy });
  return true;
}

/** Wrap a constructor (`new X()`), keeping X.prototype.constructor pointing at what the page sees. */
export function wrapConstructor<C extends new (...a: never[]) => object>(host: object, name: string, after: (made: InstanceType<C>, args: ConstructorParameters<C>) => void): boolean {
  const desc = getDesc(host, name);
  if (!desc || typeof desc.value !== "function") return false;
  const original = desc.value as C;
  const proxy = cloak(original, {
    construct(target, args, newTarget) {
      const made = R.construct(target, args, newTarget === proxy ? target : newTarget) as InstanceType<C>;
      safely(() => after(made, args as ConstructorParameters<C>));
      return made;
    },
  });
  define(host, name, { ...desc, value: proxy });
  const pd = getDesc(original.prototype, "constructor");
  if (pd) define(original.prototype, "constructor", { ...pd, value: proxy });
  return true;
}

/** Run bookkeeping that must never throw into the page. */
export function safely(fn: () => void) {
  try {
    fn();
  } catch {
    /* the app keeps working; we just know less */
  }
}

/** Answer the extension's requests of one kind. `respond` may be called later (async answers). */
export function serve(kind: string, handler: (arg: unknown, respond: (data: unknown) => void) => void) {
  apply(addListener, document, [
    REQ,
    (e: Event) => {
      safely(() => {
        const req = parse(String((e as CustomEvent).detail)) as Request;
        if (req.kind !== kind && req.kind !== "*") return;
        handler(req.arg, (data) => apply(dispatch, document, [new Custom(RES, { detail: stringify({ id: req.id, kind, data }) })]));
      });
    },
  ]);
}

/** Base64 of bytes, in chunks (large files). */
export function base64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000) as unknown as number[]);
  return btoa(s);
}
