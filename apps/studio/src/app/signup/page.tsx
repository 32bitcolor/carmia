import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthCard } from "@/components/AuthCard";
import { OrgAndSlug, PasswordPair } from "@/components/SlugField";
import { currentUser } from "@/lib/auth";
import { signupEnabled, TENANT_DOMAIN } from "@/lib/tenants";
import { signupAction } from "./actions";

export const metadata = { title: "Get your own CourseForge" };

export default async function SignupPage() {
  await connection();
  if (!signupEnabled()) notFound();
  if (await currentUser()) redirect("/");
  return (
    <AuthCard
      title="Get your own CourseForge"
      subtitle="Your team gets its own CourseForge at its own address, with its own members, courses and settings. We review each request by hand and email you when it's ready: then sign in with the email and password you choose here."
      action={signupAction}
      submit="Request my CourseForge"
      after={
        <p className="mt-6 text-center text-[13px] text-ink-3">
          Already have an account here?{" "}
          <Link href="/login" className="font-semibold text-ink underline underline-offset-2">
            Sign in
          </Link>
        </p>
      }
    >
      <OrgAndSlug domain={TENANT_DOMAIN} />
      <div>
        <label className="label" htmlFor="name">
          Your name
        </label>
        <input className="field" id="name" name="name" autoComplete="name" required maxLength={80} />
      </div>
      <div>
        <label className="label" htmlFor="email">
          Work email
        </label>
        <input className="field" id="email" name="email" type="email" autoComplete="email" required maxLength={200} />
      </div>
      <PasswordPair />
      <div>
        <label className="label" htmlFor="note">
          What will you use it for? <span className="font-normal text-ink-3">(optional)</span>
        </label>
        <textarea className="field h-auto py-2" id="note" name="note" rows={3} maxLength={1000} />
      </div>
      {/* Hidden from people (and screen readers); bots fill it in. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
    </AuthCard>
  );
}
