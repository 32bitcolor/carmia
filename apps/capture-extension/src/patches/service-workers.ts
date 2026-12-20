/**
 * Service workers are paused while capturing: a page's service worker answers requests from its own
 * cache, out of the extension's sight, so files can be missed. Registering one fails, the way it does
 * in a private window that disallows them; apps already handle that. Turn on "Allow service workers"
 * to skip this.
 */
import { serve, wrapMethod } from "./lib";

const Rejected = Promise;
const Ex = DOMException;
let blocked = 0;
wrapMethod<ServiceWorkerContainer["register"]>((window as unknown as { ServiceWorkerContainer?: { prototype: object } }).ServiceWorkerContainer?.prototype, "register", () => {
  blocked++;
  return Rejected.reject(new Ex("Failed to register a ServiceWorker: The operation is insecure.", "SecurityError")) as never;
});
serve("stats", (_a, respond) => respond({ patch: "serviceWorkers", blocked }));
