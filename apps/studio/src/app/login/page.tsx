import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthCard } from "@/components/AuthCard";
import { sessionUser } from "@/lib/auth";
import { rootPrisma } from "@/lib/db";
import { SsoOrgForm } from "@/components/SsoOrgForm";
import { soleOrg } from "@/lib/org";
import { safeNext } from "@/lib/safe-next";
import { anyOrgHasSso, ssoConfigured } from "@/lib/sso";
import { loginAction } from "../actions";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string; sso_error?: string; password?: string; expired?: string }> }) {
  await connection(); // reads the database: render per request
  const { next, reset, sso_error, password, expired } = await searchParams;
  const back = safeNext(next);
  const s = await sessionUser();
  if (s) redirect(s.mustSetUp ? `/two-factor?next=${encodeURIComponent(back)}` : back);
  if ((await rootPrisma.user.count()) === 0) redirect("/setup");
  // A self-hosted install (one organization) shows its name and SSO button. A shared install (web.carmia.io)
  // shows plain "Sign in", and people whose organization uses SSO find it by its sign-in name.
  const sole = await soleOrg();
  const org = sole?.settings ?? null;
  const named = org?.name && org.name !== "Carmia";
  const sso = org ? ssoConfigured(org) : await anyOrgHasSso();
  // With SSO for everyone but owners, the password form is a way back in: tucked behind a link.
  const ownersOnly = sso && org?.ssoPasswordSignIn === "owners";
  const showForm = !ownersOnly || password === "1";
  return (
    <AuthCard
      title={named ? `Sign in to ${org!.name}` : "Sign in"}
      subtitle={back.startsWith("/oauth/") ? "Sign in to connect an app to Carmia." : "Welcome back."}
      action={loginAction}
      submit="Sign in"
      hideForm={!showForm}
      before={
        sso && (
          <div className="mb-5">
            {sso_error && (
              <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">
                {sso_error.slice(0, 400)}
              </p>
            )}
            {org ? (
              <a href={`/auth/sso/start?next=${encodeURIComponent(back)}`} className="btn-primary h-11 w-full">
                {org.ssoButtonLabel || "Sign in with SSO"}
              </a>
            ) : (
              <SsoOrgForm next={back} />
            )}
            {showForm ? (
              <p className="mt-4 flex items-center gap-3 text-[12px] text-ink-3" aria-hidden>
                <span className="h-px flex-1 bg-line" /> or with a password <span className="h-px flex-1 bg-line" />
              </p>
            ) : (
              <p className="mt-4 text-center text-[12.5px] text-ink-3">
                Owner without single sign-on?{" "}
                <Link href={`/login?password=1&next=${encodeURIComponent(back)}`} className="font-semibold text-ink-2 underline underline-offset-2">
                  Sign in with a password
                </Link>
              </p>
            )}
          </div>
        )
      }
    >
      <input type="hidden" name="next" value={back} />
      {expired === "1" && (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
          That sign-in ran out of time or had too many wrong codes. Enter your password again.
        </p>
      )}
      {reset === "1" && (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Your password is changed. Sign in with the new one.
        </p>
      )}
      {reset === "setup" && (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Your password is saved. Sign in to get started.
        </p>
      )}
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input className="field" id="email" name="email" type="email" autoComplete="email" required autoFocus />
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <label className="label" htmlFor="password">Password</label>
          <Link href="/forgot" className="text-[12.5px] font-semibold text-ink-2 underline underline-offset-2">
            Forgot password?
          </Link>
        </div>
        <input className="field" id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
    </AuthCard>
  );
}
