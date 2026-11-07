/** Screen-capture types shared by the server (lib/capture.ts) and the studio UI. */
export type CaptureStep = { action: "goto" | "click" | "fill" | "select" | "press" | "hover" | "scroll" | "wait"; target?: string; value?: string; ms?: number };
export type Highlight = { target: string; label?: string; numbered?: boolean; color?: string };
export interface RecipeInput {
  name: string;
  url: string;
  steps?: CaptureStep[];
  width?: number;
  height?: number;
  scale?: number;
  crop?: string | null;
  highlights?: Highlight[];
  redactions?: string[];
  ignore?: string[];
  /** CSS selectors hidden in this screenshot (temporary messaging the profile's cleanup misses). */
  hide?: string[];
  alt?: string;
}

/** A name from a page's address: "#/settings" → "Settings", "#/devices/list" → "Devices list", "#/users/add" → "Add user", "#/devices/new/macos" → "New device (macOS)", an id → "Users (example)". */
export function pageName(url: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "Page";
  }
  const route = (/^#!?\//.test(u.hash) ? u.hash.replace(/^#!?\/?/, "") : u.pathname).split(/[?#]/)[0]!;
  const segs = route.split("/").filter(Boolean).map((x) => decodeURIComponent(x));
  if (!segs.length) return "Home";
  const SPECIAL: Record<string, string> = { ldap: "LDAP", saas: "SaaS", mdm: "MDM", sso: "SSO", api: "API", mfa: "MFA", vpn: "VPN", idp: "IdP", saml: "SAML", scim: "SCIM", radius: "RADIUS", macos: "macOS", ios: "iOS", ipados: "iPadOS", windows: "Windows", linux: "Linux", android: "Android" };
  const words = (s: string) =>
    s
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[-_]+/g, " ")
      .toLowerCase()
      .split(" ")
      .filter(Boolean)
      .map((w) => SPECIAL[w] ?? w)
      .join(" ");
  const cap = (s: string) => s.replace(/^[a-z]/, (c) => c.toUpperCase());
  const singular = (s: string) => s.replace(/ies$/, "y").replace(/(?<!s)s$/, "");
  const isId = (s: string) => /^(?:[0-9a-f]{16,}|[0-9a-f-]{36}|\d+)$/i.test(s);
  const VERB = /^(add|new|create|edit)$/i;
  const GENERIC = /^(list|index|overview|home|all|details|view)$/i;
  const last = segs.at(-1)!;
  const parent = segs.at(-2);
  if (isId(last)) return parent ? `${cap(words(parent))} (example)` : "Page";
  if (VERB.test(last) && parent) return cap(`${words(last)} ${singular(words(parent))}`);
  if (parent && VERB.test(parent) && segs.length >= 3) return cap(`${words(parent)} ${singular(words(segs.at(-3)!))} (${words(last)})`);
  if (GENERIC.test(last) && parent) return cap(`${words(parent)} ${words(last)}`);
  return cap(words(last));
}
