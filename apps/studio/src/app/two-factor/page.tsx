import { redirect } from "next/navigation";
import { connection } from "next/server";
import { logoutAction } from "@/app/actions";
import { Logo } from "@/components/AuthCard";
import { TwoFactorCard } from "@/components/account/TwoFactorCard";
import { sessionUser } from "@/lib/auth";
import { orgSettingsFor } from "@/lib/org";
import { safeNext } from "@/lib/safe-next";

export const metadata = { title: "Set up two-factor sign-in", robots: { index: false } };

/** Where someone lands whose organization requires two-factor sign-in and who doesn't have it yet. Nothing else opens until they do. */
export default async function SetUpTwoFactorPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  await connection();
  const next = safeNext((await searchParams).next);
  const s = await sessionUser();
  if (!s) redirect("/login");
  if (!s.mustSetUp) redirect(next);
  const org = await orgSettingsFor(s.user.orgId);
  return (
    <main className="mx-auto min-h-dvh max-w-3xl space-y-6 px-4 py-10">
      <div className="flex items-center gap-2.5">
        <Logo />
        <span className="text-[15px] font-bold tracking-tight">Carmia</span>
      </div>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Set up two-factor sign-in</h1>
        <p className="mt-1.5 max-w-prose text-sm text-ink-2">
          {org.name === "Carmia" ? "Your organization" : org.name} requires it. Choose a passkey or an authenticator app; it takes about a minute. Then you can carry on.
        </p>
      </div>
      <TwoFactorCard userId={s.user.id} next={next} />
      <form action={logoutAction} className="text-[13px] text-ink-2">
        Signed in as {s.user.email}.{" "}
        <button className="font-semibold underline underline-offset-2">Sign out</button>
      </form>
    </main>
  );
}
