import { AdminShell, ago } from "@/components/admin/AdminShell";
import { LtiUrl, ManualPlatformForm, RegistrationLink } from "@/components/admin/LtiForms";
import { requireOwner } from "@/lib/auth";
import { listPlatforms, LTI_URLS } from "@/lib/lti";
import { removeLtiPlatformAction } from "../lti-actions";

export const metadata = { title: "LMS connections · Admin" };

export default async function LtiAdmin() {
  const user = await requireOwner();
  const platforms = await listPlatforms();
  return (
    <AdminShell
      user={user}
      active="lti"
      title="LMS connections"
      intro="LMSs connected over LTI 1.3 (Moodle, Canvas, Blackboard, Brightspace and others). Instructors add Carmia courses straight from the LMS, learners open them there, and their results go to the LMS gradebook. Courses are offered to LMSs from Export → LMS link (LTI) in the course."
    >
      <RegistrationLink />
      <div className="card relative overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Connected LMSs</caption>
          <thead className="border-b border-line bg-canvas text-left text-[12px] font-semibold text-ink-2">
            <tr>
              <th scope="col" className="px-4 py-2.5">LMS</th>
              <th scope="col" className="px-4 py-2.5">Client ID</th>
              <th scope="col" className="px-4 py-2.5">Launches</th>
              <th scope="col" className="px-4 py-2.5">Last launch</th>
              <th scope="col" className="px-4 py-2.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {platforms.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-ink-3">
                  No LMS connected yet.
                </td>
              </tr>
            )}
            {platforms.map((p) => (
              <tr key={p.id} className="border-t border-line">
                <td className="px-4 py-2.5">
                  <span className="font-semibold">{p.name}</span>
                  <span className="block text-[12px] text-ink-3">
                    {p.issuer} · {p.source === "dynamic" ? "registration link" : "by hand"}
                  </span>
                </td>
                <td className="px-4 py-2.5 font-mono text-[12.5px]">{p.clientId}</td>
                <td className="px-4 py-2.5 tabular-nums">{p.launches}</td>
                <td className="px-4 py-2.5 text-ink-2">{p.lastLaunchAt ? ago(p.lastLaunchAt) : "Never"}</td>
                <td className="px-4 py-2.5 text-right">
                  <form action={removeLtiPlatformAction}>
                    <input type="hidden" name="id" value={p.id} />
                    <button className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]" aria-label={`Disconnect ${p.name}`}>
                      Disconnect
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card p-5">
        <h2 className="text-[15px] font-semibold">Tool details</h2>
        <p className="mt-1 text-sm text-ink-2">For LMSs set up by hand. Messages: resource link and deep linking. Grades: Assignment and Grade Services (score).</p>
        <div className="mt-3">
          <LtiUrl label="Tool / target link URL" value={LTI_URLS.launch} />
          <LtiUrl label="Login initiation URL" value={LTI_URLS.login} />
          <LtiUrl label="Redirect URI" value={LTI_URLS.launch} />
          <LtiUrl label="Deep linking URL" value={LTI_URLS.deepLink} />
          <LtiUrl label="Public keyset (JWKS) URL" value={LTI_URLS.jwks} />
        </div>
      </div>
      <ManualPlatformForm />
    </AdminShell>
  );
}
