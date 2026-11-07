"use client";

import { Check } from "lucide-react";
import { useActionState, useState } from "react";
import { saveNotificationPrefsAction, savePreferencesAction, updateProfileAction, type ProfileState } from "@/app/settings/account/actions";
import { KIND_IDS, NOTIFICATION_KINDS } from "@/lib/notification-kinds";
import type { Preferences } from "@/lib/preferences";

function Status({ state, ok }: { state: ProfileState; ok: string }) {
  if (state?.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>;
  if (state?.ok)
    return (
      <p role="status" className="flex items-center gap-1 text-sm text-emerald-700">
        <Check size={15} /> {ok}
      </p>
    );
  return null;
}

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(updateProfileAction, undefined);
  const [nextEmail, setNextEmail] = useState(email);
  return (
    <form action={action} className="card max-w-xl space-y-4 p-5">
      <h2 className="text-[15px] font-semibold">Profile</h2>
      <div>
        <label className="label" htmlFor="p-name">
          Name
        </label>
        <input className="field" id="p-name" name="name" defaultValue={name} required maxLength={80} autoComplete="name" />
        <p className="mt-1 text-[12px] text-ink-3">Shown to co-editors, on comments and in the audit log.</p>
      </div>
      <div>
        <label className="label" htmlFor="p-email">
          Email (you sign in with this)
        </label>
        <input className="field" id="p-email" name="email" type="email" value={nextEmail} onChange={(e) => setNextEmail(e.target.value)} required autoComplete="email" />
      </div>
      {nextEmail.trim().toLowerCase() !== email && (
        <div>
          <label className="label" htmlFor="p-pass">
            Current password (to confirm the new email)
          </label>
          <input className="field" id="p-pass" name="password" type="password" required autoComplete="current-password" />
        </div>
      )}
      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save profile"}
        </button>
        <Status state={state} ok="Profile saved" />
      </div>
    </form>
  );
}

export function PreferencesForm({ prefs }: { prefs: Preferences }) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(savePreferencesAction, undefined);
  return (
    <form action={action} className="card max-w-xl space-y-4 p-5">
      <h2 className="text-[15px] font-semibold">Editor preferences</h2>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Animations in the editor</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="reduceMotion" value="system" defaultChecked={prefs.reduceMotion === "system"} /> Follow my device&apos;s setting
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name="reduceMotion" value="always" defaultChecked={prefs.reduceMotion === "always"} /> Always reduce motion
        </label>
        <p className="text-[12px] text-ink-3">Courses keep their own motion for learners; preview it with the player&apos;s Reduce motion switch.</p>
      </fieldset>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="openSettingsOnSelect" defaultChecked={prefs.openSettingsOnSelect} className="mt-1" />
        <span>
          <span className="font-medium">Open block settings when I select a block</span>
          <span className="block text-[12.5px] text-ink-2">Off: open them with the settings button on the block toolbar.</span>
        </span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="shortcutHints" defaultChecked={prefs.shortcutHints} className="mt-1" />
        <span className="font-medium">Show keyboard shortcut hints under the lesson</span>
      </label>
      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save preferences"}
        </button>
        <Status state={state} ok="Saved. Applies next time you open a course." />
      </div>
    </form>
  );
}

export function NotificationPrefsForm({ emailOff, email, emailOn }: { emailOff: string[]; email: string; emailOn: boolean }) {
  const [state, action, pending] = useActionState<ProfileState, FormData>(saveNotificationPrefsAction, undefined);
  return (
    <form action={action} className="card max-w-xl space-y-4 p-5">
      <div>
        <h2 className="text-[15px] font-semibold">Email notifications</h2>
        <p className="mt-1 text-sm text-ink-2">
          Everything appears in Notifications in the sidebar. Choose what is also emailed to {email}.
        </p>
      </div>
      {!emailOn && <p className="rounded-lg border border-line bg-canvas px-3 py-2 text-[13px] text-ink-2">Email isn&apos;t turned on for this organisation yet, so these apply once an owner sets it up.</p>}
      <fieldset className="space-y-3">
        <legend className="sr-only">Email me about</legend>
        {KIND_IDS.map((k) => (
          <label key={k} className="flex items-start gap-3 text-sm">
            <input type="checkbox" name={`email-${k}`} defaultChecked={!emailOff.includes(k)} className="mt-1" />
            <span>
              <span className="font-medium">{NOTIFICATION_KINDS[k].label}</span>
              <span className="block text-[12.5px] text-ink-2">{NOTIFICATION_KINDS[k].help}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        <Status state={state} ok="Saved" />
      </div>
    </form>
  );
}
