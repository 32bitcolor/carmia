import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthCard } from "@/components/AuthCard";
import { currentChallenge } from "@/lib/two-factor";
import { verifyAction } from "./actions";

export const metadata = { title: "Two-factor sign-in", robots: { index: false } };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ with?: string }> }) {
  await connection();
  const c = await currentChallenge();
  if (!c) redirect("/login?expired=1");
  const recovery = (await searchParams).with === "recovery";
  const link = "font-semibold text-ink-2 underline underline-offset-2";
  return (
    <AuthCard
      key={recovery ? "recovery" : "app"}
      title={recovery ? "Enter a recovery code" : "Enter your code"}
      subtitle={recovery ? "One of the codes you saved when you turned on two-factor sign-in. Each works once." : "Open your authenticator app and enter the 6-digit code it shows for Carmia."}
      action={verifyAction}
      submit="Continue"
      after={
        <div className="mt-6 space-y-2 text-[13px] text-ink-2">
          <p>
            {recovery ? (
              <Link href="/login/verify" className={link}>
                Use your authenticator app
              </Link>
            ) : (
              <>
                Don&apos;t have your app?{" "}
                <Link href="/login/verify?with=recovery" className={link}>
                  Use a recovery code
                </Link>
              </>
            )}
          </p>
          {recovery && <p>No codes left either? Ask an owner of your organization for help.</p>}
          <p>
            Signing in as {c.user.email}.{" "}
            <Link href="/login" className={link}>
              Use another account
            </Link>
          </p>
        </div>
      }
    >
      <div>
        <label className="label" htmlFor="code">
          {recovery ? "Recovery code" : "6-digit code"}
        </label>
        {recovery ? (
          <input className="field font-mono" id="code" name="code" required autoFocus autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="xxxx-xxxx-xxxx-xxxx" maxLength={60} />
        ) : (
          <input className="field text-lg tracking-[0.25em] tabular-nums" id="code" name="code" required autoFocus autoComplete="one-time-code" inputMode="numeric" maxLength={20} />
        )}
      </div>
    </AuthCard>
  );
}
