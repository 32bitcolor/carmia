import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthCard } from "@/components/AuthCard";
import { PasswordPair } from "@/components/PasswordPair";
import { rootPrisma } from "@/lib/db";
import { setupAction } from "../actions";

export const metadata = { title: "Set up" };

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  await connection(); // reads the database: render per request
  if ((await rootPrisma.user.count()) > 0) redirect("/login");
  const { token } = await searchParams;
  if (process.env.SETUP_TOKEN && token !== process.env.SETUP_TOKEN) {
    return (
      <main className="grid min-h-dvh place-items-center px-4 text-center">
        <div className="max-w-sm">
          <h1 className="text-xl font-bold tracking-tight">Setup link required</h1>
          <p className="mt-2 text-sm text-ink-3">This server is waiting for its owner. Open the setup link the installer printed. To see it again, run this on the server:</p>
          <p className="mt-3">
            <code className="rounded-md border border-line bg-panel px-2 py-1 font-mono text-[13px]">sudo carmia setup-link</code>
          </p>
        </div>
      </main>
    );
  }
  return (
    <AuthCard title="Welcome to Carmia" subtitle="Create your owner account. Next, a few quick steps: your organization, email and team." action={setupAction} submit="Create account and continue">
      <input type="hidden" name="token" value={token ?? ""} />
      <div>
        <label className="label" htmlFor="name">Your name</label>
        <input className="field" id="name" name="name" autoComplete="name" required autoFocus />
      </div>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input className="field" id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <PasswordPair />
    </AuthCard>
  );
}
