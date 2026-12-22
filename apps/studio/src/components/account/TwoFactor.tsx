"use client";

import { Copy, Download, KeyRound, Printer, ShieldCheck, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { copyText } from "@/components/CopyButton";
import { confirmAppAction, newRecoveryCodesAction, startAppAction, turnOffAction, type AppKey } from "@/app/settings/account/two-factor-actions";

type Step = { at: "idle"; note?: string } | { at: "identify"; for: "app" | "codes" | "off" } | { at: "scan"; app: AppKey } | { at: "codes"; codes: string[]; fresh: boolean };

const ASK = {
  app: { title: "Set up an authenticator app", help: "First, confirm it's you.", submit: "Continue" },
  codes: { title: "Make new recovery codes", help: "Your old codes stop working as soon as the new ones are made.", submit: "Make new codes" },
  off: { title: "Turn off two-factor sign-in", help: "After this, your password alone is enough to sign in. Your recovery codes are deleted too.", submit: "Turn off two-factor" },
} as const;

/** Account → Password and sign-in: a second step after the password (an authenticator app, with recovery codes). */
export function TwoFactor({ on, since, used, recoveryLeft }: { on: boolean; since: string | null; used: string | null; recoveryLeft: number }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ at: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step.at);
  const go = (s: Step) => (setError(null), setStep(s));

  // Each step replaces the one before: take the keyboard and screen reader along.
  useEffect(() => {
    if (shown.current !== step.at) heading.current?.focus();
    shown.current = step.at;
  }, [step.at]);

  /** Run a step's action; a problem is shown in place, with what was typed still there. */
  function submit<T extends object>(action: (f: FormData) => Promise<T | { error: string }>, then: (r: T) => void) {
    return (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      setError(null);
      start(async () => {
        const r = await action(data).catch(() => ({ error: "Something went wrong. Check your connection and try again." }));
        if ("error" in r) setError(r.error as string);
        else then(r as T);
      });
    };
  }
  const done = (note: string) => (go({ at: "idle", note }), router.refresh());

  return (
    <section className="card max-w-3xl" aria-labelledby="two-factor-title">
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <ShieldCheck size={20} className={`mt-0.5 shrink-0 ${on ? "text-emerald-700" : "text-ink-3"}`} aria-hidden />
        <div className="min-w-0">
          <h2 id="two-factor-title" ref={step.at === "idle" ? heading : undefined} tabIndex={-1} className="text-[15px] font-semibold outline-none">
            Two-factor sign-in
            <span className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-semibold ${on ? "bg-emerald-50 text-emerald-800" : "bg-canvas text-ink-2"}`}>{on ? "On" : "Off"}</span>
          </h2>
          <p className="text-[12.5px] text-ink-2">After your password, enter a code from an app on your phone. Someone who learns your password still can&apos;t sign in.</p>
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
            {on ? (
              <>
                <ul className="divide-y divide-line text-sm">
                  <Row icon={<Smartphone size={18} />} title="Authenticator app" detail={`Set up ${since}${used ? ` · last used ${used}` : ""}`}>
                    <button type="button" className="btn-ghost h-9 border border-line px-3 text-[13px]" onClick={() => go({ at: "identify", for: "app" })}>
                      Change app
                    </button>
                  </Row>
                  <Row
                    icon={<KeyRound size={18} />}
                    title="Recovery codes"
                    detail={recoveryLeft === 0 ? "None left. Make new ones now, so you can still get in without your phone." : `${recoveryLeft} left. Each signs you in once if you don't have your phone.`}
                    warn={recoveryLeft <= 2}
                  >
                    <button type="button" className="btn-ghost h-9 border border-line px-3 text-[13px]" onClick={() => go({ at: "identify", for: "codes" })}>
                      Make new codes
                    </button>
                  </Row>
                </ul>
                <button type="button" className="btn-ghost h-9 px-3 text-[13px] text-red-700 hover:bg-red-50" onClick={() => go({ at: "identify", for: "off" })}>
                  Turn off two-factor
                </button>
              </>
            ) : (
              <button type="button" className="btn-primary" onClick={() => go({ at: "identify", for: "app" })}>
                Set up two-factor
              </button>
            )}
          </div>
        )}

        {step.at === "identify" && (
          <form
            key={step.for}
            className="max-w-sm space-y-4"
            onSubmit={
              step.for === "app"
                ? submit(startAppAction, (app) => go({ at: "scan", app }))
                : step.for === "codes"
                  ? submit(newRecoveryCodesAction, (r) => go({ at: "codes", codes: r.recovery, fresh: false }))
                  : submit(turnOffAction, () => done("Two-factor sign-in is off."))
            }
          >
            <div>
              <h3 ref={heading} tabIndex={-1} className="text-[14px] font-semibold outline-none">{on && step.for === "app" ? "Change your authenticator app" : ASK[step.for].title}</h3>
              <p className="text-[13px] text-ink-2">{on && step.for === "app" ? "The app you use now keeps working until the new one is set up." : ASK[step.for].help}</p>
            </div>
            <Field label="Current password" name="password" type="password" autoComplete="current-password" />
            {on && <Field label="Two-factor code, or a recovery code" name="code" autoComplete="one-time-code" />}
            <Problem text={error} />
            <Buttons pending={pending} submit={ASK[step.for].submit} danger={step.for === "off"} cancel={() => go({ at: "idle" })} />
          </form>
        )}

        {step.at === "scan" && (
          <form className="space-y-4" onSubmit={submit(confirmAppAction, (r) => (r.recovery ? go({ at: "codes", codes: r.recovery, fresh: true }) : done("Your new authenticator app is set up. The old one no longer works.")))}>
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

function Codes({ codes, fresh, heading, onDone }: { codes: string[]; fresh: boolean; heading: React.RefObject<HTMLHeadingElement | null>; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const text = `Carmia recovery codes (${location.host})\nEach code signs you in once, instead of the code from your authenticator app.\n\n${codes.join("\n")}\n`;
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
          {fresh && "Two-factor sign-in is on, and your other browsers were signed out. "}If you lose your phone, one of these codes gets you in. Each works once. Keep them somewhere safe that isn&apos;t your phone, such as a password manager. They won&apos;t be shown again.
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
        <p className="font-medium">{title}</p>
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
