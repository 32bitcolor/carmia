"use client";

import { startAuthentication, startRegistration, type PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { Copy, Download, Fingerprint, KeyRound, Printer, ShieldCheck, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { askConfirmAction, confirmAppAction, finishPasskeyAction, newRecoveryCodesAction, removeStepAction, renamePasskeyAction, startAppAction, startPasskeyAction, turnOffAction, type AppKey, type Who } from "@/app/settings/account/two-factor-actions";
import { copyText } from "@/components/CopyButton";
import { isMovingOn, passkeyProblem } from "./passkey-client";

export type PasskeyRow = { id: string; name: string; since: string; used: string | null };
type Task = { do: "app" } | { do: "passkey" } | { do: "codes" } | { do: "off" } | { do: "remove-app" } | { do: "remove-passkey"; id: string; name: string };
type Step = { at: "idle"; note?: string } | { at: "identify"; task: Task } | { at: "scan"; app: AppKey } | { at: "make"; options: PublicKeyCredentialCreationOptionsJSON } | { at: "codes"; codes: string[]; fresh: boolean };

/** Account → Password and sign-in: a second step after the password (passkeys, an authenticator app, recovery codes). */
export function TwoFactor({ on, app, passkeys, passkeysWork, recoveryLeft, device, next }: { on: boolean; app: { since: string; used: string | null } | null; passkeys: PasskeyRow[]; passkeysWork: boolean; recoveryLeft: number; device: string; next?: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ at: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step.at);
  const go = (s: Step) => (setError(null), setStep(s));
  const ask = (task: Task) => go({ at: "identify", task });
  const only = (app ? 1 : 0) + passkeys.length === 1;

  // Each step replaces the one before: take the keyboard and screen reader along.
  useEffect(() => {
    if (shown.current !== step.at) heading.current?.focus();
    shown.current = step.at;
  }, [step.at]);

  /** Run a step; a problem is shown in place, with what was typed still there. */
  function run<T extends object>(action: () => Promise<T | { error: string } | null>, then: (r: T) => void) {
    setError(null);
    start(async () => {
      const r = await action().catch((e) => (isMovingOn(e) ? null : { error: "Something went wrong. Check your connection and try again." }));
      if (!r) return;
      if ("error" in r) setError(r.error as string);
      else then(r as T);
    });
  }
  // Set up because it had to be: on to where they were going (a full load, now that everything opens).
  const done = (note: string) => (next ? location.assign(next) : (go({ at: "idle", note }), router.refresh()));
  const finished = (note: string) => (r: { recovery: string[] | null }) => (r.recovery ? go({ at: "codes", codes: r.recovery, fresh: true }) : done(note));
  const removed = (note: string) => (r: { off: boolean }) => done(r.off ? "Two-factor sign-in is off." : note);

  const TASKS: Record<Task["do"], { title: string; help: string; submit: string; danger?: boolean }> = {
    app: { title: app ? "Change your authenticator app" : "Set up an authenticator app", help: app ? "The app you use now keeps working until the new one is set up." : "First, confirm it's you.", submit: "Continue" },
    passkey: { title: "Add a passkey", help: "First, confirm it's you.", submit: "Continue" },
    codes: { title: "Make new recovery codes", help: "Your old codes stop working as soon as the new ones are made.", submit: "Make new codes" },
    off: { title: "Turn off two-factor sign-in", help: "After this, your password alone is enough to sign in. Your passkeys, authenticator app and recovery codes are removed from your account.", submit: "Turn off two-factor", danger: true },
    "remove-app": { title: "Remove your authenticator app", help: only ? "It's your only second step, so this turns two-factor sign-in off." : "Its codes stop working.", submit: "Remove app", danger: true },
    "remove-passkey": { title: "Remove a passkey", help: only ? "It's your only second step, so this turns two-factor sign-in off." : "It stops signing you in. Delete it from your device or password manager too.", submit: "Remove passkey", danger: true },
  };
  /** Once it's clear who's asking. */
  function carryOut(task: Task, who: () => Promise<Who | null | { error: string }>) {
    const act = <T extends object>(fn: (w: Who) => Promise<T | { error: string }>) => async () => {
      const w = await who();
      return w && !("error" in w) ? fn(w as Who) : (w as { error: string } | null);
    };
    if (task.do === "app") return run(act(startAppAction), (a) => go({ at: "scan", app: a }));
    if (task.do === "passkey") return run(act(startPasskeyAction), (r) => go({ at: "make", options: r.options }));
    if (task.do === "codes") return run(act(newRecoveryCodesAction), (r) => go({ at: "codes", codes: r.recovery, fresh: false }));
    if (task.do === "off") return run(act(turnOffAction), () => done("Two-factor sign-in is off."));
    if (task.do === "remove-app") return run(act((w) => removeStepAction(w, { app: true })), removed("Your authenticator app was removed."));
    return run(act((w) => removeStepAction(w, { passkey: task.id })), removed(`“${task.name}” was removed.`));
  }
  const small = "btn-ghost h-9 border border-line px-3 text-[13px]";

  return (
    <section className="card max-w-3xl" aria-labelledby="two-factor-title">
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <ShieldCheck size={20} className={`mt-0.5 shrink-0 ${on ? "text-emerald-700" : "text-ink-3"}`} aria-hidden />
        <div className="min-w-0">
          <h2 id="two-factor-title" ref={step.at === "idle" ? heading : undefined} tabIndex={-1} className="text-[15px] font-semibold outline-none">
            Two-factor sign-in
            <span className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${on ? "bg-emerald-50 text-emerald-800" : "bg-canvas text-ink-2"}`}>{on ? "On" : "Off"}</span>
          </h2>
          <p className="text-[12.5px] text-ink-2">After your password, confirm it&apos;s you with a passkey or a code from an app. Someone who learns your password still can&apos;t sign in.</p>
        </div>
      </div>
      <div className="p-5">
        {step.at === "idle" && (
          <div className="space-y-4">
            {step.note && (
              <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                {step.note}
              </p>
            )}
            <ul className="divide-y divide-line text-sm">
              {passkeys.map((k) => (
                <PasskeyItem key={k.id} k={k} remove={() => ask({ do: "remove-passkey", id: k.id, name: k.name })} />
              ))}
              <Row
                icon={<Fingerprint size={18} />}
                title={passkeys.length ? "Another passkey" : "Passkey or security key"}
                detail={passkeysWork ? (passkeys.length ? "Add one for each device you use, so losing one doesn't lock you out." : "Your fingerprint, face, screen lock or a security key. The quickest way, and a fake sign-in page can't steal it.") : "Not available here: passkeys need this Carmia to have an https:// address with a name."}
              >
                {passkeysWork && (
                  <button type="button" className={on || passkeys.length ? small : "btn-primary"} onClick={() => ask({ do: "passkey" })}>
                    Add a passkey
                  </button>
                )}
              </Row>
              <Row icon={<Smartphone size={18} />} title="Authenticator app" detail={app ? `Set up ${app.since}${app.used ? ` · last used ${app.used}` : ""}` : "6-digit codes from an app on your phone. Works with every browser."}>
                <button type="button" className={small} onClick={() => ask({ do: "app" })}>
                  {app ? "Change app" : "Set up an app"}
                </button>
                {app && (
                  <button type="button" className="btn-ghost h-9 px-3 text-[13px] text-red-700 hover:bg-red-50" onClick={() => ask({ do: "remove-app" })} aria-label="Remove authenticator app">
                    Remove
                  </button>
                )}
              </Row>
              {on && (
                <Row icon={<KeyRound size={18} />} title="Recovery codes" detail={recoveryLeft === 0 ? "None left. Make new ones now, so you can still get in if you lose your devices." : `${recoveryLeft} left. Each signs you in once if you can't use the ways above.`} warn={recoveryLeft <= 2}>
                  <button type="button" className={small} onClick={() => ask({ do: "codes" })}>
                    Make new codes
                  </button>
                </Row>
              )}
            </ul>
            {on && (
              <button type="button" className="btn-ghost h-9 px-3 text-[13px] text-red-700 hover:bg-red-50" onClick={() => ask({ do: "off" })}>
                Turn off two-factor
              </button>
            )}
          </div>
        )}

        {step.at === "identify" && (
          <Identify
            key={step.task.do}
            heading={heading}
            text={{ ...TASKS[step.task.do], ...(step.task.do === "remove-passkey" && { title: `Remove “${step.task.name}”` }) }}
            needsCode={on}
            withPasskey={on && passkeysWork && passkeys.length > 0}
            hasApp={!!app}
            pending={pending}
            error={error}
            submit={(who) => carryOut(step.task, who)}
            cancel={() => go({ at: "idle" })}
          />
        )}

        {step.at === "make" && (
          <form
            className="max-w-sm space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get("name") ?? "");
              run(async () => {
                let answer;
                try {
                  answer = await startRegistration({ optionsJSON: step.options });
                } catch (x) {
                  return { error: passkeyProblem(x) ?? "No passkey was made. Try again when you're ready." };
                }
                return finishPasskeyAction(answer, name);
              }, finished(`“${name.trim() || "Passkey"}” was added.`));
            }}
          >
            <div>
              <h3 ref={heading} tabIndex={-1} className="text-[14px] font-semibold outline-none">Name your passkey</h3>
              <p className="text-[13px] text-ink-2">So you can tell it apart later. Your browser then asks where to save it: this device, your password manager, your phone or a security key.</p>
            </div>
            <Field label="Name" name="name" defaultValue={device} maxLength={60} autoCapitalize="sentences" />
            <Problem text={error} />
            <Buttons pending={pending} submit="Create passkey" cancel={() => go({ at: "idle" })} />
          </form>
        )}

        {step.at === "scan" && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const code = String(new FormData(e.currentTarget).get("code") ?? "");
              run(() => confirmAppAction(code), finished(app ? "Your new authenticator app is set up. The old one no longer works." : "Your authenticator app is set up."));
            }}
          >
            <h3 ref={heading} tabIndex={-1} className="text-[14px] font-semibold outline-none">Add Carmia to your authenticator app</h3>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-[200px_minmax(0,1fr)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={step.app.qr} width={200} height={200} alt="QR code for your authenticator app. The same key is given as text on this page." className="rounded-lg border border-line bg-white" />
              <div className="space-y-3 text-[13.5px] text-ink-2">
                <p>Scan the QR code with an authenticator app, such as Google Authenticator, Microsoft Authenticator, 1Password or Apple Passwords.</p>
                <p className="hidden pointer-coarse:block">
                  On this phone?{" "}
                  <a href={step.app.uri} className="font-semibold text-ink underline underline-offset-2">
                    Open it in your authenticator app
                  </a>
                </p>
                <div>
                  <p>Can&apos;t scan it? Enter this key in the app:</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2">
                    <code className="rounded bg-canvas px-2 py-1 font-mono text-[13px] break-words text-ink">{step.app.key}</code>
                    <CopyText text={step.app.key.replace(/ /g, "")} label="Copy key" />
                  </p>
                </div>
              </div>
            </div>
            <div className="max-w-xs">
              <Field label="6-digit code from the app" name="code" autoComplete="one-time-code" inputMode="numeric" />
            </div>
            <Problem text={error} />
            <Buttons pending={pending} submit={on ? "Use this app" : "Turn on two-factor"} cancel={() => go({ at: "idle" })} />
          </form>
        )}

        {step.at === "codes" && <Codes codes={step.codes} fresh={step.fresh} heading={heading} onDone={() => done(step.fresh ? "Two-factor sign-in is on." : "Your new recovery codes are ready. The old ones no longer work.")} />}
      </div>
    </section>
  );
}

/** Who's asking: the password, and the second step when there is one. */
function Identify({ heading, text, needsCode, withPasskey, hasApp, pending, error, submit, cancel }: { heading: React.RefObject<HTMLHeadingElement | null>; text: { title: string; help: string; submit: string; danger?: boolean }; needsCode: boolean; withPasskey: boolean; hasApp: boolean; pending: boolean; error: string | null; submit: (who: () => Promise<Who | null | { error: string }>) => void; cancel: () => void }) {
  const [usePasskey, setUsePasskey] = useState(withPasskey);
  return (
    <form
      className="max-w-sm space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const password = String(f.get("password") ?? "");
        submit(async () => {
          if (!needsCode || !usePasskey) return { password, code: String(f.get("code") ?? "") };
          const options = await askConfirmAction();
          if (!options) return { error: "You don't have a passkey any more. Use a code instead." };
          try {
            return { password, passkey: await startAuthentication({ optionsJSON: options }) };
          } catch (x) {
            return { error: passkeyProblem(x) ?? "No passkey was used. Try again when you're ready, or use a code." };
          }
        });
      }}
    >
      <div>
        <h3 ref={heading} tabIndex={-1} className="text-[14px] font-semibold break-words outline-none">{text.title}</h3>
        <p className="text-[13px] text-ink-2">{text.help}</p>
      </div>
      <Field label="Current password" name="password" type="password" autoComplete="current-password" />
      {needsCode && !usePasskey && <Field label={hasApp ? "Two-factor code, or a recovery code" : "A recovery code"} name="code" autoComplete="one-time-code" />}
      {needsCode && withPasskey && (
        <p className="text-[13px] text-ink-2">
          {usePasskey ? "You'll be asked for your passkey next. " : ""}
          <button type="button" className="font-semibold text-ink underline underline-offset-2" onClick={() => setUsePasskey(!usePasskey)}>
            {usePasskey ? "Use a code instead" : "Use your passkey instead"}
          </button>
        </p>
      )}
      <Problem text={error} />
      <Buttons pending={pending} submit={text.submit} danger={text.danger} cancel={cancel} />
    </form>
  );
}

function PasskeyItem({ k, remove }: { k: PasskeyRow; remove: () => void }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  const close = () => (setEditing(false), setTimeout(() => button.current?.focus()));
  if (editing)
    return (
      <li className="py-3 first:pt-0">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const name = String(new FormData(e.currentTarget).get("name") ?? "");
            start(async () => {
              await renamePasskeyAction(k.id, name);
              close();
            });
          }}
          onKeyDown={(e) => e.key === "Escape" && close()}
        >
          <div className="min-w-[12rem] flex-1">
            <Field label="Passkey name" name="name" defaultValue={k.name} maxLength={60} autoCapitalize="sentences" autoFocus />
          </div>
          <button className="btn-primary h-10" disabled={pending}>
            Save
          </button>
          <button type="button" className="btn-ghost h-10" onClick={close}>
            Cancel
          </button>
        </form>
      </li>
    );
  return (
    <Row icon={<Fingerprint size={18} />} title={k.name} detail={`Passkey added ${k.since}${k.used ? ` · last used ${k.used}` : ""}`}>
      <button ref={button} type="button" className="btn-ghost h-9 border border-line px-3 text-[13px]" onClick={() => setEditing(true)} aria-label={`Rename ${k.name}`}>
        Rename
      </button>
      <button type="button" className="btn-ghost h-9 px-3 text-[13px] text-red-700 hover:bg-red-50" onClick={remove} aria-label={`Remove ${k.name}`}>
        Remove
      </button>
    </Row>
  );
}

function Codes({ codes, fresh, heading, onDone }: { codes: string[]; fresh: boolean; heading: React.RefObject<HTMLHeadingElement | null>; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const text = `Carmia recovery codes (${location.host})\nEach code signs you in once, instead of your passkey or authenticator app.\n\n${codes.join("\n")}\n`;
  // They're shown only now: ask before the page closes on someone who hasn't saved them.
  useEffect(() => {
    if (saved) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [saved]);
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = "carmia-recovery-codes.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const print = () => {
    const f = document.createElement("iframe");
    f.style.cssText = "position:fixed;width:0;height:0;border:0";
    f.title = "Recovery codes";
    f.srcdoc = `<pre style="font:16px/1.8 ui-monospace,monospace">${text.replace(/[&<]/g, (c) => (c === "&" ? "&amp;" : "&lt;"))}</pre>`;
    f.onload = () => (f.contentWindow?.focus(), f.contentWindow?.print(), setTimeout(() => f.remove(), 60_000));
    document.body.append(f);
  };
  const small = "btn-ghost h-9 border border-line px-3 text-[13px]";
  return (
    <div className="space-y-4">
      <div>
        <h3 ref={heading} tabIndex={-1} className="text-[14px] font-semibold outline-none">Save your recovery codes</h3>
        <p className="max-w-prose text-[13px] text-ink-2">
          {fresh && "Two-factor sign-in is on, and your other browsers were signed out. "}If you lose your phone or passkey, one of these codes gets you in. Each works once. Keep them somewhere safe that isn&apos;t only on your phone. They won&apos;t be shown again.
        </p>
      </div>
      <ol className="grid max-w-md grid-cols-1 gap-x-8 gap-y-1.5 rounded-lg bg-canvas px-4 py-3 font-mono text-[14px] sm:grid-cols-2" aria-label="Recovery codes">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <CopyText text={text} label="Copy" />
        <button type="button" className={small} onClick={download}>
          <Download size={14} aria-hidden /> Download
        </button>
        <button type="button" className={small} onClick={print}>
          <Printer size={14} aria-hidden /> Print
        </button>
      </div>
      <label className="flex items-center gap-2.5 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="size-4 accent-accent" /> I&apos;ve saved these codes
      </label>
      <button type="button" className="btn-primary" disabled={!saved} onClick={onDone}>
        Done
      </button>
    </div>
  );
}

function CopyText({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"" | "Copied" | "Couldn't copy: select the text instead">("");
  return (
    <button type="button" className="btn-ghost h-9 border border-line px-3 text-[13px]" onClick={() => void copyText(text).then((ok) => setState(ok ? "Copied" : "Couldn't copy: select the text instead"))}>
      <Copy size={14} aria-hidden /> <span aria-live="polite">{state || label}</span>
    </button>
  );
}

function Row({ icon, title, detail, warn, children }: { icon: ReactNode; title: string; detail: string; warn?: boolean; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0">
      <span className="text-ink-3" aria-hidden>
        {icon}
      </span>
      <div className="min-w-[12rem] flex-1">
        <p className="font-medium break-words">{title}</p>
        <p className={`text-[12.5px] ${warn ? "text-amber-900" : "text-ink-2"}`}>{detail}</p>
      </div>
      {children}
    </li>
  );
}

function Field({ label, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="field" required maxLength={300} autoCapitalize="none" autoCorrect="off" spellCheck={false} {...input} />
    </div>
  );
}

const Problem = ({ text }: { text: string | null }) =>
  text ? (
    <p role="alert" className="max-w-prose rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
      {text}
    </p>
  ) : null;

const Buttons = ({ pending, submit, cancel, danger }: { pending: boolean; submit: string; cancel: () => void; danger?: boolean }) => (
  <div className="flex flex-wrap gap-2">
    <button className={danger ? "btn bg-red-700 text-white hover:bg-red-800" : "btn-primary"} disabled={pending}>
      {pending ? "Please wait…" : submit}
    </button>
    <button type="button" className="btn-ghost" onClick={cancel}>
      Cancel
    </button>
  </div>
);
