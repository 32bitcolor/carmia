/**
 * WebGL canvases. Without preserveDrawingBuffer the browser clears a WebGL canvas's pixels once a
 * frame is shown, so reading it later (as a capture does) gives a blank picture. This asks for the
 * buffer to be kept. It costs a little GPU memory and nothing else.
 */
import { serve, wrapMethod } from "./lib";

let contexts = 0;
const WEBGL = /^(webgl2?|experimental-webgl)$/;
const wrap = (proto: object | undefined) =>
  wrapMethod<HTMLCanvasElement["getContext"]>(proto, "getContext", (orig, self, args) => {
    const [kind, attrs] = args as unknown as [string, Record<string, unknown> | undefined];
    if (typeof kind === "string" && WEBGL.test(kind) && !(attrs && attrs.preserveDrawingBuffer)) {
      contexts++;
      return Reflect.apply(orig, self, [kind, { ...(attrs ?? {}), preserveDrawingBuffer: true }]) as never;
    }
    return Reflect.apply(orig, self, args);
  });
wrap(HTMLCanvasElement.prototype);
serve("stats", (_a, respond) => respond({ patch: "webgl", contexts }));
