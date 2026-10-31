import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthCard } from "@/components/AuthCard";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { orgSettings } from "@/lib/org";
import { loginAction } from "../actions";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  await connection(); // reads the database: render per request
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (await currentUser()) redirect(safeNext);
  if ((await prisma.user.count()) === 0) redirect("/setup");
  const org = await orgSettings();
  const named = org.name && org.name !== "CourseForge";
  return (
    <AuthCard title={named ? `Sign in to ${org.name}` : "Sign in"} subtitle={safeNext.startsWith("/oauth/") ? "Sign in to connect an app to CourseForge." : "Welcome back."} action={loginAction} submit="Sign in">
      <input type="hidden" name="next" value={safeNext} />
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input className="field" id="email" name="email" type="email" autoComplete="email" required autoFocus />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input className="field" id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
    </AuthCard>
  );
}
