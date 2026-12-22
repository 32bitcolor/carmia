import { Download, Monitor } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { NotificationPrefsForm, PreferencesForm, ProfileForm } from "@/components/account/AccountForms";
import { ago } from "@/components/admin/AdminShell";
import { PasswordForm } from "@/components/PasswordForm";
import { TwoFactor } from "@/components/account/TwoFactor";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { timeAgo } from "@/lib/format";
import { emailConfigured } from "@/lib/notify";
import { orgSettings } from "@/lib/org";
import { readPreferences } from "@/lib/preferences";
import { passkeysAvailable, twoFactorStatus } from "@/lib/two-factor";
import { revokeSessionAction, signOutOtherSessionsAction } from "./actions";

export const metadata = { title: "Your account" };

const TABS = [
  ["profile", "Profile"],
  ["security", "Password and sign-in"],
  ["preferences", "Preferences"],
  ["notifications", "Notifications"],
  ["data", "Your data"],
] as const;

/** A readable device name from a user agent. */
function device(ua: string) {
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ tab?: string; required?: string }> }) {
  const user = await requireUser();
  const { tab: t = "profile", required } = await searchParams;
  const tab = TABS.some(([id]) => id === t) ? t : "profile";
  const [row, sessions, org, twoFactor] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { preferences: true, createdAt: true } }),
    prisma.session.findMany({ where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" } }),
    orgSettings(),
    twoFactorStatus(user.id),
  ]);
  return (
    <AppShell user={user} active="account">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Your account</h1>
          <p className="mt-1 text-sm text-ink-2">
            {user.name} ({user.email}) · {user.role[0] + user.role.slice(1).toLowerCase()} in {org.name}
          </p>
        </div>
        {(required || user.mustChangePassword) && (
          <p role="alert" className="max-w-xl rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            Choose a new password to continue. Your current one was set by an owner and only works once.
          </p>
        )}
        <nav aria-label="Account sections" className="flex flex-wrap gap-1 border-b border-line">
          {TABS.map(([id, label]) => (
            <Link key={id} href={`/settings/account?tab=${id}`} aria-current={tab === id ? "page" : undefined} className={`-mb-px border-b-2 px-3 pb-2.5 text-sm font-semibold ${tab === id ? "border-accent text-ink" : "border-transparent text-ink-3 hover:text-ink-2"}`}>
              {label}
            </Link>
          ))}
        </nav>

        {tab === "profile" && <ProfileForm name={user.name} email={user.email} />}

        {tab === "security" && (
          <>
            <PasswordForm minLength={Math.max(8, org.minPasswordLength)} />
            {user.ssoOrgId && !twoFactor.on ? (
              <p className="max-w-3xl text-[13px] text-ink-2">You sign in with single sign-on, so two-factor sign-in is handled by your organization&apos;s identity provider.</p>
            ) : (
              <TwoFactor
                on={twoFactor.on}
                app={twoFactor.appSince && { since: timeAgo(twoFactor.appSince), used: twoFactor.appUsedAt && timeAgo(twoFactor.appUsedAt) }}
                passkeys={twoFactor.passkeys.map((k) => ({ id: k.id, name: k.name, since: timeAgo(k.createdAt), used: k.lastUsedAt && timeAgo(k.lastUsedAt) }))}
                passkeysWork={passkeysAvailable()}
                recoveryLeft={twoFactor.recoveryLeft}
                device={device((await headers()).get("user-agent") ?? "")}
              />
            )}
            <section className="card max-w-3xl overflow-hidden" aria-labelledby="sessions-title">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
                <div>
                  <h2 id="sessions-title" className="text-[15px] font-semibold">
                    Signed-in browsers
                  </h2>
                  <p className="text-[12.5px] text-ink-2">Sign out of anywhere you don&apos;t recognize. Browsers stay signed in for {org.sessionDays} days.</p>
                </div>
                {sessions.length > 1 && (
                  <form action={signOutOtherSessionsAction}>
                    <button className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]">Sign out everywhere else</button>
                  </form>
                )}
              </div>
              <ul>
                {sessions.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 border-b border-line px-5 py-3 text-sm last:border-0">
                    <Monitor size={18} className="shrink-0 text-ink-3" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {device(s.userAgent)}
                        {s.id === user.sessionId && <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">This browser</span>}
                      </p>
                      <p className="text-[12.5px] text-ink-2">
                        Signed in {ago(s.createdAt)} · active {ago(s.lastSeenAt)}
                        {s.ip && ` · ${s.ip}`}
                      </p>
                    </div>
                    {s.id !== user.sessionId && (
                      <form action={revokeSessionAction}>
                        <input type="hidden" name="id" value={s.id} />
                        <button className="btn-ghost h-8 px-2.5 text-[12.5px] text-red-700 hover:bg-red-50" aria-label={`Sign out ${device(s.userAgent)}`}>
                          Sign out
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            <p className="max-w-3xl text-[12.5px] text-ink-2">
              AI assistants connect with their own tokens: manage them in <Link href="/settings/connections" className="underline underline-offset-2">AI connections</Link>.
            </p>
          </>
        )}

        {tab === "preferences" && <PreferencesForm prefs={readPreferences(row.preferences)} />}
        {tab === "notifications" && <NotificationPrefsForm emailOff={readPreferences(row.preferences).emailOff} email={user.email} emailOn={emailConfigured().ok && org.emailNotifications} />}

        {tab === "data" && (
          <section className="card max-w-xl space-y-3 p-5">
            <h2 className="text-[15px] font-semibold">Your data</h2>
            <p className="text-sm text-ink-2">
              Download a copy of what Carmia holds about you: your profile, signed-in browsers, AI tokens (names and dates only, never the secrets), the courses you own, your uploads and comments, and your activity log. You joined {ago(row.createdAt).toLowerCase()}.
            </p>
            <a href="/api/account/export" className="btn-primary inline-flex" download>
              <Download size={15} /> Download my data (JSON)
            </a>
            <p className="text-[12.5px] text-ink-3">To leave this Carmia, ask an owner to remove your account; your courses move to someone who stays.</p>
          </section>
        )}
      </main>
    </AppShell>
  );
}
