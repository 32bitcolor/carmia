import Link from "next/link";
import { connection } from "next/server";
import { AuthCard } from "@/components/AuthCard";
import { PasswordPair } from "@/components/SlugField";
import { orgSettings } from "@/lib/org";
import { findReset } from "@/lib/password-reset";
import { resetAction } from "../../forgot/actions";

export const metadata = { title: "Choose a new password", robots: { index: false } };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const reset = await findReset(token);
  if (!reset)
    return (
      <main className="grid min-h-screen place-items-center px-4">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-bold tracking-tight">This link has expired</h1>
          <p className="mt-1.5 text-sm text-ink-2">Reset links work once, for an hour. Ask for a new one.</p>
          <Link href="/forgot" className="btn-primary mt-6 w-full justify-center">
            Get a new link
          </Link>
        </div>
      </main>
    );
  const min = (await orgSettings()).minPasswordLength;
  return (
    <AuthCard title="Choose a new password" subtitle={`For ${reset.user.email}. You'll be signed out everywhere else.`} action={resetAction} submit="Save new password">
      <input type="hidden" name="token" value={token} />
      <PasswordPair min={min} hint={`At least ${min} characters.`} />
    </AuthCard>
  );
}
