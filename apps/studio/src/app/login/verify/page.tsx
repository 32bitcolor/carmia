import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthCard } from "@/components/AuthCard";
import { PasskeyButton } from "@/components/account/PasskeyButton";
import { currentChallenge, passkeysAvailable, twoFactorStatus } from "@/lib/two-factor";
import { verifyAction } from "./actions";

export const metadata = { title: "Two-factor sign-in", robots: { index: false } };

const WAYS = {
  passkey: { title: "Use your passkey", subtitle: "Confirm it's you with your fingerprint, face, screen lock or security key.", link: "Use a passkey", label: "" },
  app: { title: "Enter your code", subtitle: "Open your authenticator app and enter the 6-digit code it shows for Carmia.", link: "Use a code from your authenticator app", label: "6-digit code" },
  recovery: { title: "Enter a recovery code", subtitle: "One of the codes you saved when you turned on two-factor sign-in. Each works once.", link: "Use a recovery code", label: "Recovery code" },
} as const;
type Way = keyof typeof WAYS;

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ with?: string }> }) {
  await connection();
  const c = await currentChallenge();
  if (!c) redirect("/login?expired=1");
  const s = await twoFactorStatus(c.userId);
  // Passkeys first: quickest, and the only one a look-alike site can't trick out of someone.
  const ways: Way[] = [...(s.passkeys.length && passkeysAvailable() ? (["passkey"] as const) : []), ...(s.appSince ? (["app"] as const) : []), "recovery"];
  const asked = (await searchParams).with as Way | undefined;
  const way = asked && ways.includes(asked) ? asked : ways[0]!;
  const w = WAYS[way];
  const link = "font-semibold text-ink-2 underline underline-offset-2";
  return (
    <AuthCard
      key={way}
      title={w.title}
      subtitle={w.subtitle}
      action={verifyAction}
      submit="Continue"
      hideForm={way === "passkey"}
      before={way === "passkey" ? <PasskeyButton /> : undefined}
      after={
        <div className="mt-6 space-y-2 text-[13px] text-ink-2">
          {ways
            .filter((x) => x !== way)
            .map((x) => (
              <p key={x}>
                <Link href={`/login/verify?with=${x}`} className={link}>
                  {WAYS[x].link}
                </Link>
              </p>
            ))}
          {way === "recovery" && <p>No codes left either? Ask an owner of your organization for help.</p>}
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
          {w.label}
        </label>
        {way === "recovery" ? (
          <input className="field font-mono" id="code" name="code" required autoFocus autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="xxxx-xxxx-xxxx-xxxx" maxLength={60} />
        ) : (
          <input className="field text-lg tracking-[0.25em] tabular-nums" id="code" name="code" required autoFocus autoComplete="one-time-code" inputMode="numeric" maxLength={20} />
        )}
      </div>
    </AuthCard>
  );
}
