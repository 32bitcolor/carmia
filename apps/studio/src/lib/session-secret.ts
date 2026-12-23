/**
 * SESSION_SECRET, which signs cookies and links and seals saved secrets. Never empty or short: anyone could make a
 * valid signature. Changing it signs everyone out and makes sealed secrets unreadable.
 */
export function sessionSecret(): string {
  const s = process.env.SESSION_SECRET ?? "";
  if (s.length < 32) throw Object.assign(new Error("SESSION_SECRET must be set (32+ chars)"), { code: "NO_SESSION_SECRET" });
  return s;
}
export const sessionKey = () => new TextEncoder().encode(sessionSecret());
