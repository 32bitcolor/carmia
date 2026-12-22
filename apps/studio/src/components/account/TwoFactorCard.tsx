import { headers } from "next/headers";
import { timeAgo } from "@/lib/format";
import { passkeysAvailable, twoFactorStatus } from "@/lib/two-factor";
import { TwoFactor } from "./TwoFactor";

/** A readable device name from a user agent. */
export function device(ua: string) {
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

/** Two-factor sign-in, for the account page and the page people see when they have to set it up. `next`: where to go once it's on. */
export async function TwoFactorCard({ userId, next }: { userId: string; next?: string }) {
  const s = await twoFactorStatus(userId);
  return (
    <TwoFactor
      on={s.on}
      app={s.appSince && { since: timeAgo(s.appSince), used: s.appUsedAt && timeAgo(s.appUsedAt) }}
      passkeys={s.passkeys.map((k) => ({ id: k.id, name: k.name, since: timeAgo(k.createdAt), used: k.lastUsedAt && timeAgo(k.lastUsedAt) }))}
      passkeysWork={passkeysAvailable()}
      recoveryLeft={s.recoveryLeft}
      device={device((await headers()).get("user-agent") ?? "")}
      next={next}
    />
  );
}
