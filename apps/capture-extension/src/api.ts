import { errorText, note } from "./activity-log";
import type { Connection } from "./protocol";

/** Ids and hashes out of a path, for the log: "/api/captures/collections/:id/captures". */
const route = (path: string) => path.split("?")[0]!.split("/").map((p) => (/\d/.test(p) || p.length > 20 ? ":id" : p)).join("/");

/** Ask the connected Carmia (service worker). Problems go in the activity log, with what was asked and how long it took. */
export async function api<T>(conn: Connection, path: string, init: RequestInit = {}): Promise<T> {
  const started = Date.now();
  const what = `${init.method ?? "GET"} ${route(path)}`;
  let r: Response;
  try {
    r = await fetch(conn.server + path, { ...init, headers: { authorization: `Bearer ${conn.token}`, ...(init.headers ?? {}) } });
  } catch (e) {
    note("No answer from Carmia", { request: what, ms: Date.now() - started, error: errorText(e) }, "error");
    throw e;
  }
  const body = await r.json().catch(() => null);
  if (!r.ok) {
    const said = (body as { error?: string } | null)?.error;
    note("Carmia refused a request", { request: what, status: r.status, ms: Date.now() - started, answer: said }, "error");
    throw new Error(said ?? `Carmia answered ${r.status}.`);
  }
  // A sign-in page or a proxy's error page instead of Carmia's answer.
  if (body === null) note("Carmia's answer wasn't readable", { request: what, status: r.status, type: r.headers.get("content-type") }, "warn");
  return (body ?? {}) as T;
}
