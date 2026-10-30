import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthCard } from "@/components/AuthCard";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { loginAction } from "../actions";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  await connection(); // reads the database: render per request
  if (await currentUser()) redirect("/");
  if ((await prisma.user.count()) === 0) redirect("/setup");
  return (
    <AuthCard title="Sign in" subtitle="Welcome back." action={loginAction} submit="Sign in">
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
