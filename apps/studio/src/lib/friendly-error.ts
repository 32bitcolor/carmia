/**
 * Screenshot capture errors come from the browser automation and read like
 * logs ("page.goto: net::ERR_FAILED … Call log: [2m- navigating…"). These
 * helpers turn them into one plain sentence for people, keeping the raw text
 * for a "technical details" disclosure.
 */

/** Removes terminal colour codes, with or without their escape character. */
export function stripAnsi(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\u001b?\[[0-9;]*m/g, "");
}

const REASONS: [RegExp, string][] = [
  [/ERR_NAME_NOT_RESOLVED|ENOTFOUND|getaddrinfo/i, "The app's address couldn't be found. Check the start address in the capture profile."],
  [/ERR_CONNECTION_REFUSED|ECONNREFUSED|ERR_CONNECTION_RESET|ERR_FAILED|ERR_ADDRESS_UNREACHABLE|ERR_INTERNET_DISCONNECTED/i, "The app didn't respond. It may be down or unreachable from the CourseForge server."],
  [/ERR_CERT|SSL|certificate/i, "The app's security certificate wasn't accepted."],
  [/Timeout|timed out|exceeded/i, "The page took too long to load."],
  [/sign.?in|log.?in|password|credentials|2-step|one-time code|TOTP/i, "Signing in to the app didn't work. Check the capture profile's sign-in details."],
  [/blocked|not allowed|allowed domains/i, "The page is outside the capture profile's allowed domains."],
];

/** One sentence saying what went wrong, for a notification or a run summary. */
export function captureErrorSummary(raw: string | null | undefined): string {
  if (!raw) return "Something went wrong while capturing.";
  const clean = stripAnsi(raw);
  for (const [re, text] of REASONS) if (re.test(clean)) return text;
  // Unknown: the first line, without the automation's call log.
  const first = clean.split(/Call log:|\n/)[0]!.replace(/^[a-z.]+:\s*/i, "").trim();
  return first.length > 160 ? first.slice(0, 157) + "…" : first || "Something went wrong while capturing.";
}

/** The raw error, readable: colour codes removed. */
export function captureErrorDetails(raw: string | null | undefined): string {
  return stripAnsi(raw ?? "").trim();
}
