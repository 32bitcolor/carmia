import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthCard } from "@/components/AuthCard";
import { prisma } from "@/lib/db";
import { setupAction } from "../actions";

export const metadata = { title: "Set up" };

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  await connection(); // reads the database: render per request
  if ((await prisma.user.count()) > 0) redirect("/login");
  const { token } = await searchParams;
  if (process.env.SETUP_TOKEN && token !== process.env.SETUP_TOKEN) {
    return (
      <main className="grid min-h-screen place-items-center px-4 text-center">
        <div className="max-w-sm">
          <h1 className="text-xl font-bold tracking-tight">Setup link required</h1>
          <p className="mt-2 text-sm text-ink-3">This server is waiting for its owner. Open the setup link that includes the setup token.</p>
        </div>
      </main>
    );
  }
  return (
    <AuthCard title="Set up CourseForge" subtitle="Create the owner account for this installation." action={setupAction} submit="Create account">
      <input type="hidden" name="token" value={token ?? ""} />
      <div>
        <label className="label" htmlFor="name">Your name</label>
        <input className="field" id="name" name="name" autoComplete="name" required autoFocus />
      </div>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input className="field" id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input className="field" id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
      </div>
    </AuthCard>
  );
}
