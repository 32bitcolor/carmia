import { AdminShell } from "@/components/admin/AdminShell";
import { NumberSetting, SettingsForm, ToggleSetting } from "@/components/admin/SettingsForm";
import { NotificationTest } from "@/components/admin/NotificationTest";
import { requireOwner } from "@/lib/auth";
import { KIND_IDS, NOTIFICATION_KINDS } from "@/lib/notification-kinds";
import { emailConfigured } from "@/lib/notify";
import { orgSettings } from "@/lib/org";

export const metadata = { title: "Settings · Admin" };

export default async function SettingsAdmin() {
  const user = await requireOwner();
  const s = await orgSettings();
  const mail = emailConfigured();
  const zones = Intl.supportedValuesOf("timeZone");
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
          <div>
            <label className="label" htmlFor="o-tz">
              Time zone <span className="font-normal text-ink-3">(for schedules)</span>
            </label>
            <input className="field" id="o-tz" name="timezone" defaultValue={s.timezone} list="o-tz-list" placeholder="America/Chicago" required />
            <datalist id="o-tz-list">
              {["UTC", ...zones].map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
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

      <SettingsForm
        section="tavoro"
        title="Sign in with Tavoro"
        intro={
          s.tavoroUrl ? (
            <>
              Connected to <a className="underline" href={s.tavoroUrl}>{s.tavoroWorkspace ? `${s.tavoroWorkspace} on ${s.tavoroUrl.replace(/^https?:\/\//, "")}` : s.tavoroUrl}</a>. Members of that workspace sign in with their Tavoro account, and anyone suspended or removed there is suspended here within a few minutes (owners never are).
            </>
          ) : (
            "Let people sign in with their Tavoro account. In Tavoro, open Settings → Connected apps, connect this CourseForge, and paste the key it shows here."
          )
        }
      >
        {s.tavoroUrl && (
          <p className="text-[12.5px] text-ink-2">
            Last member sync: {s.tavoroSyncedAt ? s.tavoroSyncedAt.toISOString().replace("T", " ").slice(0, 16) + " UTC" : "not yet"}
            {s.tavoroSyncError && <span className="block text-red-700">Sync problem: {s.tavoroSyncError}</span>}
          </p>
        )}
        <div>
          <label className="label" htmlFor="t-key">
            {s.tavoroUrl ? "Replace the connection key" : "Connection key"}
          </label>
          <input className="field font-mono" id="t-key" name="tavoroKey" type="password" autoComplete="off" placeholder={s.tavoroUrl ? "Saved (leave blank to keep, type - to disconnect)" : "tavoro-connect:…"} />
        </div>
        <ToggleSetting name="tavoroOnly" label="Only sign in with Tavoro" help="Members can't use a password. Owners still can, at /login?password=1, in case Tavoro is unavailable." value={s.tavoroOnly} />
        <ToggleSetting name="tavoroCreateUsers" label="Create accounts for new Tavoro members" help="Off: only people who already have a CourseForge account with the same email can sign in with Tavoro." value={s.tavoroCreateUsers} />
        <ToggleSetting
          name="tavoroRoles"
          label="Roles follow Tavoro"
          help="Tavoro workspace admins are owners here, and everyone else gets the role below; updated at each sign-in and every few minutes. Their roles can't be changed in Members while this is on. CourseForge always keeps at least one active owner. Off: the role below is only where new accounts start."
          value={s.tavoroRoles}
        />
        <div className="grid gap-1 sm:grid-cols-[1fr_160px] sm:items-center">
          <label htmlFor="t-role" className="text-sm font-medium">
            Role for Tavoro members who aren&apos;t admins
          </label>
          <select className="field" id="t-role" name="tavoroNewRole" defaultValue={s.tavoroNewRole}>
            <option value="EDITOR">Editor</option>
            <option value="VIEWER">Viewer</option>
          </select>
        </div>
      </SettingsForm>

      <SettingsForm section="review" title="Review links" intro="Review links let people without an account view a course snapshot and comment.">
        <ToggleSetting name="reviewLinksEnabled" label="Allow review links" help="Turning this off stops new links; existing links stop working too." value={s.reviewLinksEnabled} />
        <ToggleSetting name="reviewLinkRequirePassword" label="Require a password on new review links" value={s.reviewLinkRequirePassword} />
        <NumberSetting name="reviewLinkMaxDays" label="New links expire after at most" help="0 allows links that never expire." value={s.reviewLinkMaxDays} min={0} max={365} unit="days" />
      </SettingsForm>

      <SettingsForm section="images" title="Image library" intro="How long before an image is flagged as stale in Images. Screenshots count from when they were last captured or checked by a refresh run; uploads from when they were uploaded.">
        <NumberSetting name="staleAfterDays" label="Flag images as stale after" value={s.staleAfterDays} min={7} max={1095} unit="days" />
      </SettingsForm>

      <SettingsForm section="notifications" title="Notifications" intro="Everything appears in each person's Notifications in the app. Email and Slack send the same notices; each member picks which emails they get in their account settings.">
        <ToggleSetting
          name="emailNotifications"
          label="Send email notifications"
          help={mail.ok ? `Sent from ${mail.from}.` : "Email isn't set up on this server yet: add SMTP_URL (like smtps://user:password@smtp.example.com) and MAIL_FROM to the server's .env, then restart."}
          value={s.emailNotifications}
        />
        {mail.ok && <NotificationTest channel="email" label="Email me a test" />}
        <div className="space-y-3 rounded-lg border border-line p-4">
          <div>
            <label className="label" htmlFor="n-slack">
              Slack incoming webhook
            </label>
            <input className="field" id="n-slack" name="slackWebhook" type="password" autoComplete="off" placeholder={s.slackWebhook ? "Saved (leave blank to keep, type - to remove)" : "https://hooks.slack.com/services/…"} aria-describedby="n-slack-hint" />
            <p id="n-slack-hint" className="mt-1 text-[12px] text-ink-3">
              In Slack, add the Incoming Webhooks app to the channel and paste its address here. Stored encrypted and never shown again.
            </p>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Post to Slack</legend>
            {KIND_IDS.map((k) => (
              <ToggleSetting key={k} name={`slack-${k}`} label={NOTIFICATION_KINDS[k].label} help={NOTIFICATION_KINDS[k].help} value={s.slackEvents.includes(k)} />
            ))}
          </fieldset>
          {s.slackWebhook && <NotificationTest channel="slack" label="Post a test to Slack" />}
        </div>
      </SettingsForm>

      <SettingsForm section="ai" title="AI assistants" intro="Claude, ChatGPT and other MCP clients connect through AI connections. Viewers' AI access is read-only either way.">
        <ToggleSetting name="aiEnabled" label="Allow AI assistants" help="Turning this off stops every AI token and connection immediately (they work again if you turn it back on)." value={s.aiEnabled} />
        <ToggleSetting name="aiViewerAccess" label="Viewers can connect AI assistants" value={s.aiViewerAccess} />
      </SettingsForm>
    </AdminShell>
  );
}
