import { AdminShell } from "@/components/admin/AdminShell";
import { NumberSetting, SelectSetting, SettingsForm, ToggleSetting } from "@/components/admin/SettingsForm";
import { NotificationTest } from "@/components/admin/NotificationTest";
import { serverRecaptureAvailable } from "@/lib/app-connections";
import { requireOwner } from "@/lib/auth";
import { KIND_IDS, NOTIFICATION_KINDS } from "@/lib/notification-kinds";
import { emailConfigured } from "@/lib/notify";
import { orgSettings } from "@/lib/org";
import { membersWithout } from "@/lib/two-factor";

export const metadata = { title: "Settings · Admin" };

export default async function SettingsAdmin() {
  const user = await requireOwner();
  const s = await orgSettings();
  const mail = emailConfigured();
  const without = await membersWithout(user.orgId);
  const zones = Intl.supportedValuesOf("timeZone");
  return (
    <AdminShell user={user} active="settings" title="Settings" intro="Organization-wide settings and policies. Changes apply to everyone and are recorded in the audit log.">
      <SettingsForm section="organization" title="Organization" intro="Shown in the sidebar and on the sign-in page.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          help="On (like Rise): a new course is visible only to its author until it's shared or moved into a team folder. Off: everyone in the organization can see new courses. Organization owners can open every course either way."
          value={s.defaultVisibility === "PRIVATE"}
        />
      </SettingsForm>

      <SettingsForm section="security" title="Sign-in and sessions" intro="Applies at the next sign-in. Members who change their password are signed out of their other browsers.">
        <NumberSetting name="minPasswordLength" label="Minimum password length" value={s.minPasswordLength} min={8} max={64} unit="characters" />
        <NumberSetting name="sessionDays" label="Stay signed in for" help="How long a browser stays signed in." value={s.sessionDays} min={1} max={90} unit="days" />
        <NumberSetting name="idleTimeoutHours" label="Sign out after inactivity" help="0 turns this off." value={s.idleTimeoutHours} min={0} max={720} unit="hours" />
        <NumberSetting name="lockoutAttempts" label="Lock sign-in after failed attempts" help="Locks that email for 15 minutes. 0 turns this off." value={s.lockoutAttempts} min={0} max={50} unit="attempts" />
        <SelectSetting
          name="mfaRequired"
          label="Require two-factor sign-in"
          help={`For people who sign in with a password; single sign-on uses your provider's. Anyone without it sets it up at their next click, and their AI and Carmia Capture connections wait until they do. Right now, ${without.everyone === 0 ? "everyone has it" : `${without.everyone} of ${without.total} ${without.total === 1 ? "person doesn't" : "people don't"} have it${without.owners ? `, ${without.owners} of them owner${without.owners === 1 ? "" : "s"}` : ""}`}.`}
          value={s.mfaRequired}
          options={[["off", "No one"], ["owners", "Owners"], ["everyone", "Everyone"]]}
        />
      </SettingsForm>

      <SettingsForm section="review" title="Review links" intro="Review links let people without an account view a course snapshot and comment.">
        <ToggleSetting name="reviewLinksEnabled" label="Allow review links" help="Turning this off stops new links; existing links stop working too." value={s.reviewLinksEnabled} />
        <ToggleSetting name="reviewLinkRequirePassword" label="Require a password on new review links" value={s.reviewLinkRequirePassword} />
        <NumberSetting name="reviewLinkMaxDays" label="New links expire after at most" help="0 allows links that never expire." value={s.reviewLinkMaxDays} min={0} max={365} unit="days" />
      </SettingsForm>

      <SettingsForm section="images" title="Image library" intro="How long before an image is flagged as stale in Images. Pictures saved from captured screens count from when the screen was last compared with the app; uploads from when they were uploaded.">
        <NumberSetting name="staleAfterDays" label="Flag images as stale after" value={s.staleAfterDays} min={7} max={1095} unit="days" />
      </SettingsForm>

      <SettingsForm
        section="capture"
        title="Carmia Capture"
        intro="Which sites people may capture with the Carmia Capture extension. Enter host names, one per line or separated by commas; a name covers its subdomains (example.com covers app.example.com). The extension applies this when a session starts, and Carmia refuses captures from other sites."
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="c-allow">
              Only these sites <span className="font-normal text-ink-3">(empty: any site)</span>
            </label>
            <textarea className="field min-h-24 font-mono text-[13px]" id="c-allow" name="captureAllowDomains" defaultValue={s.captureAllowDomains.join("\n")} placeholder={"app.example.com\ndemo.example.com"} />
          </div>
          <div>
            <label className="label" htmlFor="c-block">
              Never these sites
            </label>
            <textarea className="field min-h-24 font-mono text-[13px]" id="c-block" name="captureBlockDomains" defaultValue={s.captureBlockDomains.join("\n")} placeholder={"mail.example.com\nbank.example.com"} />
          </div>
        </div>
      </SettingsForm>

      {serverRecaptureAvailable() && (
        <SettingsForm
          section="recapture"
          title="Server recapture"
          intro="Lets Carmia's server browser recapture screens for you. Someone signs in to each app once, themselves, in a live view inside Carmia (single sign-on, password, push or code all work); Carmia keeps only the signed-in session, encrypted, never a password. The sites rules above apply. Recaptures wait for review before anything changes in a course."
        >
          <ToggleSetting
            name="serverRecapture"
            label="Turn on server recapture"
            help="Editors can then add app connections in Captures. Turning it off stops every check and recapture at once; saved sessions are kept until you delete the connections."
            value={s.serverRecapture}
          />
          <ToggleSetting
            name="serverRecaptureSignIn"
            label="Allow saved sign-ins for app connections"
            help="Whoever manages a connection can also save a username, password and authenticator secret, so Carmia signs in again by itself when the session ends. Anyone who controls this Carmia server could then sign in to those apps as that account, past its multi-factor sign-in: use a dedicated account with only the access screenshots need. Saved sign-ins are encrypted, never shown again, and used only on the app's own sites; every automatic sign-in is in the audit log. Turning this off deletes them all."
            value={s.serverRecaptureSignIn}
          />
        </SettingsForm>
      )}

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
