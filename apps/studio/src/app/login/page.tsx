import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthCard } from "@/components/AuthCard";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { orgSettings } from "@/lib/org";
import { safeNext } from "@/lib/safe-next";
import { signupEnabled } from "@/lib/tenants";
import { loginAction } from "../actions";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; password?: string; tavoro_error?: string; reset?: string }> }) {
  await connection(); // reads the database: render per request
  const { next, password, tavoro_error, reset } = await searchParams;
  const back = safeNext(next);
  if (await currentUser()) redirect(back);
  if ((await prisma.user.count()) === 0) redirect("/setup");
  const org = await orgSettings();
  const named = org.name && org.name !== "CourseForge";
  const tavoro = !!(org.tavoroUrl && org.tavoroClientId);
  const start = `/auth/tavoro/start?next=${encodeURIComponent(back)}`;
  // Tavoro-only: go straight there (signed in to Tavoro already means no typing at all).
  // ?password=1 is the owners' way back in; an error shows here instead of looping.
  const passwordForm = !tavoro || !org.tavoroOnly || password === "1";
  if (tavoro && org.tavoroOnly && !passwordForm && !tavoro_error) redirect(start);
  return (
    <AuthCard
      title={named ? `Sign in to ${org.name}` : "Sign in"}
      subtitle={back.startsWith("/oauth/") ? "Sign in to connect an app to CourseForge." : "Welcome back."}
      action={loginAction}
      submit="Sign in"
      hideForm={!passwordForm}
      after={
        // Hosted sign-up (TENANT_SIGNUP=1): not while connecting an app, where it would only distract.
        signupEnabled() &&
        !back.startsWith("/oauth/") && (
          <p className="mt-6 text-center text-[13px] text-ink-3">
            Want a CourseForge of your own?{" "}
            <Link href="/signup" className="font-semibold text-ink underline underline-offset-2">
              Sign up
            </Link>
          </p>
        )
      }
      before={
        tavoro && (
          <div className="mt-7 space-y-4">
            {tavoro_error && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {tavoro_error.slice(0, 300)}
              </p>
            )}
            <a href={start} className="btn-primary w-full justify-center">
              Sign in with Tavoro
            </a>
            {passwordForm ? (
              <p className="flex items-center gap-3 text-[12px] text-ink-3" aria-hidden>
                <span className="h-px flex-1 bg-line" />
                {org.tavoroOnly ? "Owners: sign in with a password" : "or use a password"}
                <span className="h-px flex-1 bg-line" />
              </p>
            ) : (
              <p className="text-center text-[12px] text-ink-3">
                <a className="underline" href={`/login?password=1&next=${encodeURIComponent(back)}`}>
                  Owner? Sign in with a password
                </a>
              </p>
            )}
          </div>
        )
      }
    >
      <input type="hidden" name="next" value={back} />
      {reset === "1" && (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Your password is changed. Sign in with the new one.
        </p>
      )}
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input className="field" id="email" name="email" type="email" autoComplete="email" required autoFocus={!tavoro} />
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
