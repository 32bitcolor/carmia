import { AdminShell } from "@/components/admin/AdminShell";
import { NumberSetting, SettingsForm, ToggleSetting } from "@/components/admin/SettingsForm";
import { requireOwner } from "@/lib/auth";
import { orgSettings } from "@/lib/org";

export const metadata = { title: "Settings · Admin" };

export default async function SettingsAdmin() {
  const user = await requireOwner();
  const s = await orgSettings();
  return (
    <AdminShell user={user} active="settings" title="Settings" intro="Organisation-wide settings and policies. Changes apply to everyone and are recorded in the audit log.">
      <SettingsForm section="organization" title="Organisation" intro="Shown in the sidebar and on the sign-in page.">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="o-name">
              Name
            </label>
            <input className="field" id="o-name" name="name" defaultValue={s.name} required maxLength={80} />
          </div>
          <div>
            <label className="label" htmlFor="o-logo">
              Logo URL <span className="font-normal text-ink-3">(optional; square works best)</span>
            </label>
            <input className="field" id="o-logo" name="logoSrc" defaultValue={s.logoSrc ?? ""} placeholder="/assets/… or https://…" />
          </div>
        </div>
      </SettingsForm>

      <SettingsForm section="sharing" title="Sharing" intro="Who can see a course when it's created. Course owners can change it any time from the course's Share menu.">
        <ToggleSetting
          name="newCoursesPrivate"
          label="New courses are private"
          help="On (like Rise): a new course is visible only to its author until it's shared or moved into a team folder. Off: everyone in the organisation can see new courses. Organisation owners can open every course either way."
          value={s.defaultVisibility === "PRIVATE"}
        />
      </SettingsForm>

      <SettingsForm section="security" title="Sign-in and sessions" intro="Applies at the next sign-in. Members who change their password are signed out of their other browsers.">
        <NumberSetting name="minPasswordLength" label="Minimum password length" value={s.minPasswordLength} min={8} max={64} unit="characters" />
        <NumberSetting name="sessionDays" label="Stay signed in for" help="How long a browser stays signed in." value={s.sessionDays} min={1} max={90} unit="days" />
        <NumberSetting name="idleTimeoutHours" label="Sign out after inactivity" help="0 turns this off." value={s.idleTimeoutHours} min={0} max={720} unit="hours" />
        <NumberSetting name="lockoutAttempts" label="Lock sign-in after failed attempts" help="Locks that email for 15 minutes. 0 turns this off." value={s.lockoutAttempts} min={0} max={50} unit="attempts" />
      </SettingsForm>

      <SettingsForm section="review" title="Review links" intro="Review links let people without an account view a course snapshot and comment.">
        <ToggleSetting name="reviewLinksEnabled" label="Allow review links" help="Turning this off stops new links; existing links stop working too." value={s.reviewLinksEnabled} />
        <ToggleSetting name="reviewLinkRequirePassword" label="Require a password on new review links" value={s.reviewLinkRequirePassword} />
        <NumberSetting name="reviewLinkMaxDays" label="New links expire after at most" help="0 allows links that never expire." value={s.reviewLinkMaxDays} min={0} max={365} unit="days" />
      </SettingsForm>

      <SettingsForm section="ai" title="AI assistants" intro="Claude, ChatGPT and other MCP clients connect through AI connections. Viewers' AI access is read-only either way.">
        <ToggleSetting name="aiEnabled" label="Allow AI assistants" help="Turning this off stops every AI token and connection immediately (they work again if you turn it back on)." value={s.aiEnabled} />
        <ToggleSetting name="aiViewerAccess" label="Viewers can connect AI assistants" value={s.aiViewerAccess} />
      </SettingsForm>
    </AdminShell>
  );
}
