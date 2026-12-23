/**
 * What to tell someone when something fails. Errors thrown on purpose (`new Error("Give the folder a name.")`, and
 * our own classes) are written for people, so they pass through. Anything else came from the database, the network,
 * the file system or a bug: it's logged here, and they get the fallback.
 */
const BUILT_IN = new Set(["TypeError", "RangeError", "ReferenceError", "SyntaxError", "URIError", "EvalError", "AggregateError", "ZodError", "DOMException", "AbortError", "TimeoutError"]);

function isForPeople(e: unknown): e is Error {
  if (!(e instanceof Error) || !e.message || e.message.length > 700) return false;
  // Node, Prisma, Postgres, jose and undici errors all carry a string code; ours never do.
  return !BUILT_IN.has(e.name) && !e.name.startsWith("Prisma") && typeof (e as { code?: unknown }).code !== "string";
}

export function errorText(e: unknown, fallback = "Something went wrong. Try again."): string {
  if (isForPeople(e)) return e.message;
  // P2025: the row isn't there (someone else deleted it).
  if ((e as { code?: unknown } | null)?.code === "P2025") return "That doesn't exist any more. Reload the page.";
  console.error("[error]", e);
  return fallback;
}
