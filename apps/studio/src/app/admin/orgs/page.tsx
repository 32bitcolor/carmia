import { AdminShell } from "@/components/admin/AdminShell";
import { CreateOrgForm, OrgRequests, OrgsTable } from "@/components/admin/OrgsAdmin";
import { requireOperator } from "@/lib/auth";
import { listOrgs, listRequests, signupEnabled } from "@/lib/orgs";

export const metadata = { title: "Organizations · Admin" };

/** Operators of this install: every organization, sign-up requests, create and suspend. */
export default async function OrgsAdmin() {
  const user = await requireOperator();
  const [orgs, requests] = await Promise.all([listOrgs(), listRequests()]);
  const pending = requests.filter((r) => r.status === "PENDING");
  return (
    <AdminShell
      user={user}
      active="orgs"
      title="Organizations"
      intro="Every organization on this Carmia. Each one has its own members, courses, brand kits and settings, and none can see another's. You see this page because you operate this install."
    >
      {(signupEnabled() || requests.length > 0) && (
        <section aria-labelledby="req-h" className="space-y-3">
          <h2 id="req-h" className="text-[15px] font-semibold">
            Sign-up requests {pending.length > 0 && <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[12px] font-semibold text-amber-950">{pending.length} waiting</span>}
          </h2>
          {!signupEnabled() && <p className="text-sm text-ink-2">Sign-up is off (set ORG_SIGNUP=1 on the server to open it). Earlier requests are below.</p>}
          <OrgRequests rows={requests.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), readyAt: r.readyAt?.toISOString() ?? null }))} />
        </section>
      )}
      <section aria-labelledby="orgs-h" className="space-y-3">
        <h2 id="orgs-h" className="text-[15px] font-semibold">
          All organizations <span className="font-normal text-ink-3">({orgs.length})</span>
        </h2>
        <OrgsTable rows={orgs.map((o) => ({ ...o, createdAt: o.createdAt.toISOString() }))} currentOrgId={user.orgId} />
      </section>
      <CreateOrgForm />
    </AdminShell>
  );
}
