import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthCard, Logo } from "@/components/AuthCard";
import { currentUser } from "@/lib/auth";
import { resetAvailable } from "@/lib/password-reset";
import { forgotAction } from "./actions";

export const metadata = { title: "Forgot password" };

const back = (
  <p className="mt-6 text-center text-[13px] text-ink-3">
    <Link href="/login" className="font-semibold text-ink underline underline-offset-2">
      Back to sign in
    </Link>
  </p>
);

export default async function ForgotPage({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  await connection();
  if (await currentUser()) redirect("/");
  if ((await searchParams).sent === "1")
    return (
      <main className="grid min-h-screen place-items-center px-4">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5">
            <Logo />
            <span className="text-[15px] font-bold tracking-tight">CourseForge</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Check your email</h1>
          <p role="status" className="mt-1.5 text-sm text-ink-2">
            If that address has an account here, we've sent it a link to choose a new password. It works once, for an hour. Nothing there after a few minutes? Check your spam folder, or ask an owner of this CourseForge.
          </p>
          {back}
        </div>
      </main>
    );
  if (!resetAvailable())
    return (
      <main className="grid min-h-screen place-items-center px-4">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-bold tracking-tight">Forgot your password?</h1>
          <p className="mt-1.5 text-sm text-ink-2">This CourseForge can't send email, so ask one of its owners to reset your password (Admin → Members).</p>
          {back}
        </div>
      </main>
    );
  return (
    <AuthCard title="Forgot your password?" subtitle="Enter the email you sign in with and we'll send you a link to choose a new password." action={forgotAction} submit="Send me a link" after={back}>
      <div>
        <label className="label" htmlFor="email">
          Email
        </label>
        <input className="field" id="email" name="email" type="email" autoComplete="email" required autoFocus maxLength={320} />
      </div>
    </AuthCard>
  );
}
