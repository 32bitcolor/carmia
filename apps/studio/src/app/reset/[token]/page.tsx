import Link from "next/link";
import { connection } from "next/server";
import { AuthCard } from "@/components/AuthCard";
import { PasswordPair } from "@/components/PasswordPair";
import { findReset, minPasswordFor } from "@/lib/password-reset";
import { resetAction } from "../../forgot/actions";

export const metadata = { title: "Choose a new password", robots: { index: false } };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const reset = await findReset(token);
  if (!reset)
    return (
      <main className="grid min-h-dvh place-items-center px-4">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-bold tracking-tight">This link has expired</h1>
          <p className="mt-1.5 text-sm text-ink-2">Password links work once, and only for a while. Ask for a new one.</p>
          <Link href="/forgot" className="btn-primary mt-6 w-full justify-center">
            Get a new link
          </Link>
        </div>
      </main>
    );
  const min = await minPasswordFor(reset.user.id);
  const setup = reset.kind === "setup";
  return (
    <AuthCard
      title={setup ? "Choose your password" : "Choose a new password"}
      subtitle={setup ? `For ${reset.user.email}. Then sign in to get started.` : `For ${reset.user.email}. You'll be signed out everywhere else.`}
      action={resetAction}
      submit={setup ? "Save password" : "Save new password"}
    >
      <input type="hidden" name="token" value={token} />
      <PasswordPair min={min} hint={`At least ${min} characters.`} />
    </AuthCard>
  );
}
