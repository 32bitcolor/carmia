import { AppHeader } from "@/components/AppHeader";
import { PasswordForm } from "@/components/PasswordForm";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <div className="min-h-screen">
      <AppHeader user={user} active="account" />
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-10">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Account</h1>
          <p className="mt-1 text-sm text-ink-2">
            Signed in as {user.name} ({user.email}) · {user.role[0] + user.role.slice(1).toLowerCase()}
          </p>
        </div>
        <PasswordForm />
      </main>
    </div>
  );
}
