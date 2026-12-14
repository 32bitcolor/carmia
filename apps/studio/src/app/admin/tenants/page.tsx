import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { TenantsTable } from "@/components/admin/TenantsTable";
import { requireOwner } from "@/lib/auth";
import { capacity, listTenants, signupEnabled, TENANT_DOMAIN } from "@/lib/tenants";

export const metadata = { title: "Hosted CourseForges · Admin" };

export default async function TenantsAdmin() {
  const user = await requireOwner();
  if (!signupEnabled()) notFound();
  const [rows, cap] = await Promise.all([listTenants(), capacity()]);
  return (
    <AdminShell
      user={user}
      active="tenants"
      title="Hosted CourseForges"
      intro={
        <>
          People ask for a CourseForge of their own at <a href="/signup" className="underline underline-offset-2">/signup</a>. Approve a request and this server starts a separate install for them at <span className="font-semibold">name.{TENANT_DOMAIN}</span>, with its own database and uploads, then emails them a link to create their owner account.
        </>
      }
    >
      <p className="text-sm text-ink-2">
        <span className="font-semibold tabular-nums">
          {cap.used} of {cap.max}
        </span>{" "}
        installs in use on this server.
      </p>
      <TenantsTable rows={rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), readyAt: r.readyAt?.toISOString() ?? null }))} full={cap.used >= cap.max} />
    </AdminShell>
  );
}
