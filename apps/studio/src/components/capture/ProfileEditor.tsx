"use client";

import { Camera, Loader2, LogOut, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { describeSchedule, hourLabel, WEEKDAYS } from "@/lib/schedule";
import { deleteProfileAction, saveProfileAction, signOutProfileAction, type ProfileForm } from "@/app/capture-actions";

export interface ProfileView {
  id: string;
  name: string;
  startUrl: string;
  allowedHosts: string;
  loginMode: "auto" | "steps" | "none";
  loginSteps: string;
  has: { username: string; password: boolean; totp: boolean };
  signedIn: string | null;
  recipes: number;
  schedule: "off" | "daily" | "weekly";
  scheduleHour: number;
  scheduleDay: number;
  /** "Mon 9 Nov, 06:00" in the organization's time zone, when scheduled. */
  nextRun: string | null;
  cleanup: boolean;
  hideSelectors: string;
  hideWords: string;
}

const field = "field h-9 text-[13.5px]";
const label = "mb-1 block text-[12.5px] font-semibold text-ink-2";

/** One capture profile (or a blank one to add). Owners only. */
export function ProfileEditor({ profile, timezone }: { profile?: ProfileView; timezone: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<ProfileForm["loginMode"]>(profile?.loginMode ?? "auto");
  const [cleanup, setCleanup] = useState(profile?.cleanup ?? true);
  const [schedule, setSchedule] = useState<NonNullable<ProfileForm["schedule"]>>(profile?.schedule ?? "off");
  const id = profile?.id ?? "new";

  if (!profile && !open)
    return (
      <button type="button" className="btn-ghost h-10 border border-dashed border-line bg-white px-4 text-[13.5px]" onClick={() => setOpen(true)}>
        <Plus size={16} /> Add a capture profile
      </button>
    );

  const submit = async (form: FormData) => {
    setBusy(true);
    setError("");
    const r = await saveProfileAction({
      id: profile?.id,
      name: String(form.get("name") ?? ""),
      startUrl: String(form.get("startUrl") ?? ""),
      allowedHosts: String(form.get("allowedHosts") ?? ""),
      loginMode: mode,
      loginSteps: String(form.get("loginSteps") ?? ""),
      username: String(form.get("username") ?? ""),
      password: String(form.get("password") ?? ""),
      totp: String(form.get("totp") ?? ""),
      cleanup,
      hideSelectors: String(form.get("hideSelectors") ?? ""),
      hideWords: String(form.get("hideWords") ?? ""),
      schedule,
      scheduleHour: Number(form.get("scheduleHour") ?? 6),
      scheduleDay: Number(form.get("scheduleDay") ?? 1),
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (!profile) setOpen(false);
    router.refresh();
  };

  return (
    <form action={submit} className="card space-y-4 p-5" aria-labelledby={`cp-${id}-title`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`cp-${id}-title`} className="flex items-center gap-2 text-[15px] font-semibold">
          <Camera size={16} aria-hidden /> {profile ? profile.name : "New capture profile"}
        </h2>
        {profile && (
          <p className="text-[12.5px] text-ink-3">
            {profile.recipes} screenshot{profile.recipes === 1 ? "" : "s"} · {describeSchedule(profile).toLowerCase().replace(/^off$/, "refreshed on request")} · {profile.signedIn ? `signed in ${profile.signedIn}` : "not signed in yet"}
          </p>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className={label} htmlFor={`cp-${id}-name`}>Name</label>
          <input className={field} id={`cp-${id}-name`} name="name" defaultValue={profile?.name} placeholder="JumpCloud demo: Admin Portal" required />
        </div>
        <div>
          <label className={label} htmlFor={`cp-${id}-start`}>Start address</label>
          <input className={field} id={`cp-${id}-start`} name="startUrl" type="url" defaultValue={profile?.startUrl} placeholder="https://console.example.com/" required />
        </div>
        <div className="md:col-span-2">
          <label className={label} htmlFor={`cp-${id}-hosts`}>Allowed domains</label>
          <input className={field} id={`cp-${id}-hosts`} name="allowedHosts" defaultValue={profile?.allowedHosts} placeholder="console.example.com, *.example.com" aria-describedby={`cp-${id}-hosts-hint`} />
          <p id={`cp-${id}-hosts-hint`} className="mt-1 text-[12px] text-ink-3">
            Captures only open pages on these domains (the start address's domain if empty). <code className="font-mono">*.example.com</code> allows every subdomain. Include the sign-in page's domain if it's different.
          </p>
        </div>
      </div>

      <fieldset className="space-y-3 rounded-lg border border-line p-4">
        <legend className="px-1 text-[13px] font-semibold">Sign-in</legend>
        <div role="radiogroup" aria-label="Sign-in mode" className="flex flex-wrap gap-4 text-[13px]">
          {(
            [
              ["auto", "Automatic (email, password and code fields)"],
              ["steps", "Custom steps"],
              ["none", "No sign-in"],
            ] as const
          ).map(([v, l]) => (
            <label key={v} className="flex items-center gap-1.5">
              <input type="radio" name={`mode-${id}`} checked={mode === v} onChange={() => setMode(v)} className="accent-[var(--color-accent)]" /> {l}
            </label>
          ))}
        </div>
        {mode !== "none" && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className={label} htmlFor={`cp-${id}-user`}>Username or email</label>
              <input className={field} id={`cp-${id}-user`} name="username" autoComplete="off" placeholder={profile?.has.username || "demo-admin@example.com"} />
            </div>
            <div>
              <label className={label} htmlFor={`cp-${id}-pass`}>Password</label>
              <input className={field} id={`cp-${id}-pass`} name="password" type="password" autoComplete="new-password" placeholder={profile?.has.password ? "Saved (leave blank to keep)" : ""} />
            </div>
            <div>
              <label className={label} htmlFor={`cp-${id}-totp`}>Authenticator secret (optional)</label>
              <input className={field} id={`cp-${id}-totp`} name="totp" type="password" autoComplete="off" placeholder={profile?.has.totp ? "Saved (leave blank to keep)" : "Base32 key from the MFA setup"} />
            </div>
          </div>
        )}
        {mode === "steps" && (
          <div>
            <label className={label} htmlFor={`cp-${id}-steps`}>Sign-in steps (JSON)</label>
            <textarea
              className="field h-auto min-h-28 py-2 font-mono text-[12.5px]"
              id={`cp-${id}-steps`}
              name="loginSteps"
              defaultValue={profile?.loginSteps}
              placeholder={'[{ "action": "fill", "target": "#email", "value": "{{username}}" },\n { "action": "click", "target": "text=Continue" }]'}
            />
          </div>
        )}
        <p className="text-[12px] text-ink-3">Stored encrypted, never shown again and never given to AI assistants. To remove a saved value, type a single hyphen ( - ). Signing in again is only needed when the saved session expires.</p>
      </fieldset>

      <fieldset className="space-y-3 rounded-lg border border-line p-4">
        <legend className="px-1 text-[13px] font-semibold">Clean up before capturing</legend>
        <label className="flex items-start gap-2.5 text-[13px]">
          <input type="checkbox" className="mt-0.5 accent-[var(--color-accent)]" checked={cleanup} onChange={(e) => setCleanup(e.target.checked)} />
          <span>
            <span className="font-medium">Remove temporary messaging</span>
            <span className="block text-[12px] text-ink-3">
              Before each screenshot: close pop-ups that appear on arrival, and hide in-app guides and chat (Pendo, Appcues, Intercom, WalkMe…), toasts, cookie notices, and banners or pop-ups about a free trial or upgrading. Dialogs a screenshot&apos;s steps open on purpose stay. Each screenshot lists what was removed.
            </span>
          </span>
        </label>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className={label} htmlFor={`cp-${id}-hidewords`}>Also hide banners and pop-ups mentioning</label>
            <textarea className="field h-auto min-h-20 py-2 text-[12.5px]" id={`cp-${id}-hidewords`} name="hideWords" defaultValue={profile?.hideWords} placeholder={"scheduled maintenance\nnew feature"} aria-describedby={`cp-${id}-hidewords-hint`} />
            <p id={`cp-${id}-hidewords-hint`} className="mt-1 text-[12px] text-ink-3">One word or phrase per line. Trial and upgrade wording is covered already.</p>
          </div>
          <div>
            <label className={label} htmlFor={`cp-${id}-hidesel`}>Always hide these elements</label>
            <textarea className="field h-auto min-h-20 py-2 font-mono text-[12px]" id={`cp-${id}-hidesel`} name="hideSelectors" defaultValue={profile?.hideSelectors} placeholder={".trial-banner\n#announcement"} aria-describedby={`cp-${id}-hidesel-hint`} />
            <p id={`cp-${id}-hidesel-hint`} className="mt-1 text-[12px] text-ink-3">CSS selectors, one per line, for anything the automatic cleanup misses.</p>
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-lg border border-line p-4">
        <legend className="px-1 text-[13px] font-semibold">Scheduled refresh</legend>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className={label} htmlFor={`cp-${id}-sched`}>Refresh screenshots</label>
            <select className={`${field} w-36`} id={`cp-${id}-sched`} value={schedule} onChange={(e) => setSchedule(e.target.value as typeof schedule)}>
              <option value="off">Only on request</option>
              <option value="daily">Every day</option>
              <option value="weekly">Every week</option>
            </select>
          </div>
          {schedule === "weekly" && (
            <div>
              <label className={label} htmlFor={`cp-${id}-day`}>On</label>
              <select className={`${field} w-36`} id={`cp-${id}-day`} name="scheduleDay" defaultValue={profile?.scheduleDay ?? 1}>
                {WEEKDAYS.map((d, i) => (
                  <option key={d} value={i}>{d}</option>
                ))}
              </select>
            </div>
          )}
          {schedule !== "off" && (
            <div>
              <label className={label} htmlFor={`cp-${id}-hour`}>At</label>
              <select className={`${field} w-28`} id={`cp-${id}-hour`} name="scheduleHour" defaultValue={profile?.scheduleHour ?? 6}>
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>{hourLabel(h)}</option>
                ))}
              </select>
            </div>
          )}
        </div>
        <p className="text-[12px] text-ink-3">
          {schedule === "off"
            ? "Screenshots refresh when someone runs a refresh from the image library (or an AI assistant does)."
            : `Times are in ${timezone} (change it in Admin → Settings). Each run captures every screenshot of this profile, updates the courses that use the ones that changed, and asks their owners to review.`}
          {profile?.nextRun && schedule === profile.schedule && ` Next run: ${profile.nextRun}.`}
        </p>
      </fieldset>

      {error && (
        <p role="alert" className="text-[13px] text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary h-9 px-4 text-[13.5px]" disabled={busy}>
          {busy && <Loader2 size={15} className="animate-spin" />} {profile ? "Save" : "Add profile"}
        </button>
        {!profile && (
          <button type="button" className="btn-ghost h-9" onClick={() => setOpen(false)}>
            Cancel
          </button>
        )}
        {profile?.signedIn && (
          <button type="button" className="btn-ghost h-9 text-[13px]" onClick={async () => (await signOutProfileAction(profile.id), router.refresh())}>
            <LogOut size={14} /> Forget session
          </button>
        )}
        {profile && (
          <button
            type="button"
            className="btn-ghost ml-auto h-9 text-[13px] text-red-700 hover:bg-red-50"
            onClick={async () => {
              if (!confirm(`Delete “${profile.name}”? Its screenshots stay in the image library, but they can no longer be refreshed.`)) return;
              await deleteProfileAction(profile.id);
              router.refresh();
            }}
          >
            <Trash2 size={14} /> Delete
          </button>
        )}
      </div>
    </form>
  );
}
