"use client";

import { ArrowRight, BookOpen, Bot, Building2, Check, CircleAlert, ImageUp, Mail, Palette, Plus, Sparkles, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition, type ReactNode } from "react";
import { addSampleCourseAction, finishSetupAction, inviteTeamAction, saveOrganizationAction, sendTestEmailAction, setDefaultBrandKitAction } from "@/app/welcome/actions";
import { Logo } from "@/components/AuthCard";
import { CopyButton } from "@/components/CopyButton";
import type { Invited, Invitee, WelcomeState } from "@/lib/welcome";

/**
 * First-run setup: four short steps after the owner account exists. Every step can be skipped (and done later in
 * Admin); finishing records setupCompletedAt so the home page stops offering it.
 */
const STEPS = [
  { id: "organization", label: "Organization", icon: Building2 },
  { id: "email", label: "Email", icon: Mail },
  { id: "team", label: "Team", icon: Users },
  { id: "start", label: "Get started", icon: Sparkles },
] as const;
type StepId = (typeof STEPS)[number]["id"];

export function Welcome({ state, me, initialStep }: { state: WelcomeState; me: { name: string; email: string }; initialStep?: string }) {
  const router = useRouter();
  const [step, setStep] = useState<StepId>(STEPS.find((s) => s.id === initialStep)?.id ?? "organization");
  const [done, setDone] = useState<Set<StepId>>(new Set());
  const [finishing, startFinish] = useTransition();
  const index = STEPS.findIndex((s) => s.id === step);
  const go = (to: StepId, complete = true) => {
    if (complete) setDone((d) => new Set(d).add(step));
    setStep(to);
    window.scrollTo({ top: 0 });
    router.refresh();
  };
  const next = () => (index < STEPS.length - 1 ? go(STEPS[index + 1]!.id) : finish());
  const finish = (to = "/") =>
    startFinish(async () => {
      await finishSetupAction();
      router.push(to);
    });

  return (
    <main className="min-h-dvh px-4 pb-16 pt-8 sm:pt-12">
      <div className="mx-auto max-w-2xl">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {state.org.logoSrc ? <img src={state.org.logoSrc} alt="" className="size-7 rounded-md object-contain" /> : <Logo />}
            <span className="text-[15px] font-bold tracking-tight">{state.org.name && state.org.name !== "Carmia" ? state.org.name : "Carmia"}</span>
          </div>
          <button type="button" className="btn-ghost text-[13px]" onClick={() => finish()} disabled={finishing}>
            {state.completed ? "Back to Carmia" : "Skip setup"}
          </button>
        </header>

        <h1 className="mt-10 text-[28px] font-bold leading-tight tracking-tight">Welcome to Carmia, {me.name.split(" ")[0]}</h1>
        <p className="mt-2 text-[15px] text-ink-3">A few quick steps to make it yours. Skip anything: it&apos;s all in Admin later.</p>

        <nav aria-label="Setup steps" className="mt-8">
          <ol className="grid grid-cols-4 gap-2">
            {STEPS.map((s, i) => {
              const current = s.id === step;
              const complete = done.has(s.id) && !current;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => go(s.id, false)}
                    aria-current={current ? "step" : undefined}
                    aria-label={`Step ${i + 1}: ${s.label}${complete ? " (done)" : ""}`}
                    className={`group flex min-h-6 w-full flex-col justify-center gap-2 rounded-lg text-left text-[13px] font-semibold transition sm:min-h-0 sm:justify-start ${current ? "text-ink" : "text-ink-3 hover:text-ink-2"}`}
                  >
                    <span className={`h-1 w-full rounded-full ${current || complete || i < index ? "bg-accent" : "bg-line"}`} />
                    <span className="hidden items-center gap-1.5 sm:flex">
                      {complete ? <Check size={14} className="text-accent" aria-hidden /> : <s.icon size={14} aria-hidden />}
                      <span>
                        {s.label}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="mt-2 text-[13px] font-semibold sm:hidden" aria-hidden>
            Step {index + 1} of {STEPS.length}: {STEPS[index]!.label}
          </p>
        </nav>

        <div className="mt-6">
          {step === "organization" && <OrganizationStep state={state} onDone={next} />}
          {step === "email" && <EmailStep state={state} me={me} onDone={next} />}
          {step === "team" && <TeamStep state={state} onDone={next} />}
          {step === "start" && <StartStep state={state} onFinish={finish} finishing={finishing} />}
        </div>
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ shared */

function Card({ title, intro, children, footer }: { title: string; intro: ReactNode; children: ReactNode; footer: ReactNode }) {
  return (
    <section className="card overflow-hidden" aria-labelledby="step-title">
      <div className="p-6 sm:p-7">
        <h2 id="step-title" className="text-lg font-bold tracking-tight">
          {title}
        </h2>
        <p className="mt-1 text-sm text-ink-3">{intro}</p>
        <div className="mt-6 space-y-6">{children}</div>
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-line bg-canvas/60 px-6 py-3.5 sm:px-7">{footer}</div>
    </section>
  );
}

function Note({ tone, children }: { tone: "ok" | "warn" | "error"; children: ReactNode }) {
  const style = { ok: "bg-emerald-50 text-emerald-900", warn: "bg-amber-50 text-amber-950", error: "bg-red-50 text-red-800" }[tone];
  const Icon = tone === "ok" ? Check : CircleAlert;
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm ${style}`}>
      <Icon size={16} className="mt-0.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

function Command({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-line bg-canvas p-1.5 pl-3">
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-pre font-mono text-[12.5px] text-ink-2">{text}</code>
      <CopyButton text={text} label="command" />
    </div>
  );
}

/* ------------------------------------------------------------ 1. organization */

function OrganizationStep({ state, onDone }: { state: WelcomeState; onDone: () => void }) {
  const ids = useId();
  const browserZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", []);
  const [name, setName] = useState(state.org.name === "Carmia" ? "" : state.org.name);
  const [timezone, setTimezone] = useState(state.org.timezone === "UTC" ? browserZone : state.org.timezone);
  const [logo, setLogo] = useState(state.org.logoSrc);
  const [uploading, setUploading] = useState(false);
  const [website, setWebsite] = useState("");
  const [kit, setKit] = useState(state.brandKit);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [saving, startSave] = useTransition();
  const zones = useMemo(() => (typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [browserZone]), [browserZone]);

  const upload = async (file: File) => {
    setError("");
    setUploading(true);
    try {
      const r = await fetch(`/api/assets?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "content-type": file.type || "application/octet-stream" }, body: file });
      const j = (await r.json()) as { src?: string; error?: string };
      if (!r.ok || !j.src) throw new Error(j.error ?? "That logo didn't upload.");
      setLogo(j.src);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That logo didn't upload.");
    } finally {
      setUploading(false);
    }
  };
  const importBrand = async () => {
    setError("");
    let url = website.trim();
    if (!url) return setError("Enter your website's address, like example.com.");
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    setImporting(true);
    try {
      const r = await fetch("/api/brand/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url, name: name.trim() || undefined }) });
      const j = (await r.json()) as { id?: string; name?: string; error?: string };
      if (!r.ok || !j.id) throw new Error(j.error ?? "The brand couldn't be imported from that site.");
      await setDefaultBrandKitAction(j.id);
      setKit({ id: j.id, name: j.name ?? "Your brand" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The brand couldn't be imported from that site.");
    } finally {
      setImporting(false);
    }
  };
  const save = () =>
    startSave(async () => {
      setError("");
      const r = await saveOrganizationAction({ name, timezone, logoSrc: logo });
      if (!r.ok) return setError(r.error);
      onDone();
    });

  return (
    <Card
      title="Your organization"
      intro="Its name and logo appear in the sidebar and on the sign-in page."
      footer={
        <button type="button" className="btn-primary" onClick={save} disabled={saving || uploading || importing}>
          {saving ? "Saving…" : "Continue"} <ArrowRight size={16} aria-hidden />
        </button>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${ids}-name`}>Organization name</label>
          <input className="field" id={`${ids}-name`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Acme Learning" autoFocus maxLength={80} />
        </div>
        <div>
          <label className="label" htmlFor={`${ids}-tz`}>Time zone</label>
          <input className="field" id={`${ids}-tz`} value={timezone} onChange={(e) => setTimezone(e.target.value)} list={`${ids}-zones`} />
          <datalist id={`${ids}-zones`}>
            {zones.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </div>
      </div>

      <div>
        <span className="label" id={`${ids}-logo`}>Logo <span className="font-normal text-ink-3">(optional)</span></span>
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center overflow-hidden rounded-lg border border-line bg-canvas">{logo ? <img src={logo} alt="Your logo" className="size-full object-contain p-1" /> : <ImageUp size={18} className="text-ink-3" aria-hidden />}</span>
          <label className="btn-ghost cursor-pointer border border-line bg-white">
            {uploading ? "Uploading…" : logo ? "Change logo" : "Upload logo"}
            <input type="file" accept="image/*" className="sr-only" aria-labelledby={`${ids}-logo`} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          </label>
          {logo && (
            <button type="button" className="btn-ghost text-[13px]" onClick={() => setLogo(null)}>
              Remove
            </button>
          )}
        </div>
        <p className="mt-1.5 text-[12.5px] text-ink-3">A square image works best (PNG or SVG, at least 64 × 64).</p>
      </div>

      <div className="rounded-xl border border-line p-4">
        <div className="flex items-start gap-3">
          <Palette size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold">Bring your brand <span className="font-normal text-ink-3">(optional)</span></h3>
            <p className="mt-0.5 text-[13px] text-ink-3">Carmia reads your website&apos;s colors, fonts and logo into a brand kit, and new courses start from it.</p>
            {kit ? (
              <div className="mt-3">
                <Note tone="ok">
                  New courses use <strong>{kit.name}</strong>. Fine-tune it in{" "}
                  <Link href="/brand" className="font-semibold underline">
                    Brand kits
                  </Link>
                  .
                </Note>
              </div>
            ) : (
              <div className="mt-3 flex gap-2">
                <label className="sr-only" htmlFor={`${ids}-site`}>Your website</label>
                <input className="field" id={`${ids}-site`} value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="yourcompany.com" inputMode="url" onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void importBrand())} />
                <button type="button" className="btn-ghost h-10 shrink-0 border border-line bg-white" onClick={() => void importBrand()} disabled={importing}>
                  {importing ? "Reading the site…" : "Import"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      {error && <Note tone="error">{error}</Note>}
    </Card>
  );
}

/* ------------------------------------------------------------------ 2. email */

function EmailStep({ state, me, onDone }: { state: WelcomeState; me: { email: string }; onDone: () => void }) {
  const router = useRouter();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [sending, startSend] = useTransition();
  const [checking, startCheck] = useTransition();
  const test = () =>
    startSend(async () => {
      const r = await sendTestEmailAction();
      setResult(r.ok ? { ok: true, text: r.message ?? "Sent." } : { ok: false, text: r.error });
    });
  return (
    <Card
      title="Email"
      intro="Carmia emails invites, password resets, review requests and comment notifications."
      footer={
        <button type="button" className="btn-primary" onClick={onDone}>
          {state.email.ok ? "Continue" : "Continue without email"} <ArrowRight size={16} aria-hidden />
        </button>
      }
    >
      {state.email.ok ? (
        <>
          <Note tone="ok">
            Email is set up{state.email.from ? <>, sending as <strong>{state.email.from}</strong></> : ""}.
          </Note>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn-ghost border border-line bg-white" onClick={test} disabled={sending}>
              <Mail size={16} aria-hidden /> {sending ? "Sending…" : `Send a test to ${me.email}`}
            </button>
          </div>
          {result && <Note tone={result.ok ? "ok" : "error"}>{result.text}</Note>}
        </>
      ) : (
        <>
          <Note tone="warn">Email isn&apos;t set up yet. Carmia works without it, but you&apos;ll pass invite and password-reset links on yourself.</Note>
          <div className="space-y-3">
            <p className="text-sm text-ink-2">
              To set it up, run these on the server with your mail provider&apos;s SMTP details, then select <strong>Check again</strong>:
            </p>
            <Command text={`sudo carmia set SMTP_URL 'smtps://USER:PASSWORD@smtp.example.com:465'`} />
            <Command text={`sudo carmia set MAIL_FROM 'Carmia <carmia@yourcompany.com>'`} />
            <details className="text-[13px] text-ink-3">
              <summary className="cursor-pointer font-semibold text-ink-2">SMTP addresses for common providers</summary>
              <ul className="mt-2 space-y-1.5 pl-4 [list-style:disc]">
                <li>
                  Resend: <code className="font-mono text-[12px]">smtps://resend:API_KEY@smtp.resend.com:465</code>
                </li>
                <li>
                  Amazon SES: <code className="font-mono text-[12px]">smtps://SMTP_USER:SMTP_PASSWORD@email-smtp.us-east-1.amazonaws.com:465</code>
                </li>
                <li>
                  Postmark: <code className="font-mono text-[12px]">smtp://SERVER_TOKEN:SERVER_TOKEN@smtp.postmarkapp.com:587</code>
                </li>
                <li>
                  Microsoft 365: <code className="font-mono text-[12px]">smtp://you%40yourcompany.com:PASSWORD@smtp.office365.com:587</code> (an @ in a user name is written %40)
                </li>
              </ul>
              <p className="mt-2">Send from an address on a domain your provider has verified, or messages may land in spam.</p>
            </details>
          </div>
          <button type="button" className="btn-ghost border border-line bg-white" onClick={() => startCheck(() => router.refresh())} disabled={checking}>
            {checking ? "Checking…" : "Check again"}
          </button>
        </>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------- 3. team */

const ROLES: { id: Invitee["role"]; label: string }[] = [
  { id: "EDITOR", label: "Editor" },
  { id: "VIEWER", label: "Viewer" },
  { id: "OWNER", label: "Owner" },
];

function TeamStep({ state, onDone }: { state: WelcomeState; onDone: () => void }) {
  const ids = useId();
  const blank = (): Invitee => ({ name: "", email: "", role: "EDITOR" });
  const [people, setPeople] = useState<Invitee[]>([blank(), blank()]);
  const [invited, setInvited] = useState<Invited[] | null>(null);
  const [error, setError] = useState("");
  const [sending, startSend] = useTransition();
  const set = (i: number, patch: Partial<Invitee>) => setPeople((p) => p.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const send = () =>
    startSend(async () => {
      setError("");
      const r = await inviteTeamAction(people);
      if (!r.ok) return setError(r.error);
      setInvited(r.invited);
    });
  const anyLinks = invited?.some((i) => i.link && !i.emailed);

  return (
    <Card
      title="Invite your team"
      intro={state.email.ok ? "Each person gets an email with a link to choose their password." : "Each person gets a link to choose their password. Email isn't set up, so you'll send the links yourself."}
      footer={
        invited ? (
          <button type="button" className="btn-primary" onClick={onDone}>
            Continue <ArrowRight size={16} aria-hidden />
          </button>
        ) : (
          <>
            <button type="button" className="btn-ghost" onClick={onDone}>
              Skip for now
            </button>
            <button type="button" className="btn-primary" onClick={send} disabled={sending || !people.some((p) => p.email.trim())}>
              {sending ? "Inviting…" : state.email.ok ? "Send invites" : "Create invite links"}
            </button>
          </>
        )
      }
    >
      {invited ? (
        <div className="space-y-3">
          <ul className="divide-y divide-line rounded-xl border border-line">
            {invited.map((i) => (
              <li key={i.email} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{i.name}</span>
                  <span className="block truncate text-[12.5px] text-ink-3">{i.email}</span>
                </span>
                {i.error ? (
                  <span className="text-[13px] text-red-700">{i.error}</span>
                ) : i.joined ? (
                  <span className="text-[13px] text-ink-3">Added (they already had an account)</span>
                ) : i.emailed ? (
                  <span className="inline-flex items-center gap-1 text-[13px] text-emerald-800">
                    <Check size={14} aria-hidden /> Invite emailed
                  </span>
                ) : (
                  i.link && (
                    <span className="flex w-full items-center gap-2 sm:w-auto sm:min-w-[22rem]">
                      <input
                        readOnly
                        value={i.link}
                        aria-label={`Invite link for ${i.email}`}
                        onFocus={(e) => e.currentTarget.select()}
                        className="field h-8 min-w-0 flex-1 font-mono text-[12px] text-ink-2"
                      />
                      <CopyButton text={i.link} label={`invite link for ${i.email}`} />
                    </span>
                  )
                )}
              </li>
            ))}
          </ul>
          {anyLinks && <p className="text-[13px] text-ink-3">Send each person their link: it works once, for 7 days. You can make new ones in Admin → Members.</p>}
        </div>
      ) : (
        <div className="space-y-3">
          {people.map((p, i) => (
            <div key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1.3fr_9rem_auto] sm:items-end">
              <div>
                <label className={`label ${i ? "sm:sr-only" : ""}`} htmlFor={`${ids}-n${i}`}>Name</label>
                <input className="field" id={`${ids}-n${i}`} value={p.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Alex Rivera" autoComplete="off" />
              </div>
              <div>
                <label className={`label ${i ? "sm:sr-only" : ""}`} htmlFor={`${ids}-e${i}`}>Email</label>
                <input className="field" id={`${ids}-e${i}`} type="email" value={p.email} onChange={(e) => set(i, { email: e.target.value })} placeholder="alex@yourcompany.com" autoComplete="off" />
              </div>
              <div>
                <label className={`label ${i ? "sm:sr-only" : ""}`} htmlFor={`${ids}-r${i}`}>Role</label>
                <select className="field" id={`${ids}-r${i}`} value={p.role} onChange={(e) => set(i, { role: e.target.value as Invitee["role"] })}>
                  {ROLES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <button type="button" className="btn-ghost h-10 justify-self-end px-2.5" aria-label={`Remove ${p.email || `row ${i + 1}`}`} onClick={() => setPeople((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : [blank()]))}>
                <Trash2 size={16} aria-hidden />
                <span className="text-[13px] sm:hidden">Remove</span>
              </button>
            </div>
          ))}
          <button type="button" className="btn-ghost text-[13px]" onClick={() => setPeople((x) => [...x, blank()])}>
            <Plus size={15} aria-hidden /> Add another person
          </button>
          <p className="text-[12.5px] text-ink-3">Editors create and edit courses. Viewers view and comment. Owners can do everything, including Admin.</p>
        </div>
      )}
      {error && <Note tone="error">{error}</Note>}
    </Card>
  );
}

/* ------------------------------------------------------------- 4. get started */

function StartStep({ state, onFinish, finishing }: { state: WelcomeState; onFinish: (to?: string) => void; finishing: boolean }) {
  const [sample, setSample] = useState(state.sample?.id ?? null);
  const [error, setError] = useState("");
  const [adding, startAdd] = useTransition();
  const mcp = `${state.publicUrl}/mcp`;
  const add = () =>
    startAdd(async () => {
      setError("");
      const r = await addSampleCourseAction();
      if (!r.ok) return setError(r.error);
      setSample(r.id);
    });
  return (
    <Card
      title="You're ready"
      intro="Two good ways to start."
      footer={
        <button type="button" className="btn-primary" onClick={() => onFinish("/")} disabled={finishing}>
          {finishing ? "Finishing…" : "Go to my courses"} <ArrowRight size={16} aria-hidden />
        </button>
      }
    >
      <div className="rounded-xl border border-line p-4">
        <div className="flex items-start gap-3">
          <BookOpen size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold">Explore a finished course</h3>
            <p className="mt-0.5 text-[13px] text-ink-3">
              <em>Meetings that matter</em> uses most of Carmia&apos;s blocks: open it in the editor to see how it&apos;s built, then make it your own.
            </p>
            <div className="mt-3">
              {sample ? (
                <button type="button" className="btn-ghost border border-line bg-white" onClick={() => onFinish(`/courses/${sample}`)} disabled={finishing}>
                  <Check size={16} className="text-accent" aria-hidden /> Added: open it
                </button>
              ) : (
                <button type="button" className="btn-ghost border border-line bg-white" onClick={add} disabled={adding}>
                  {adding ? "Adding…" : "Add the sample course"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="rounded-xl border border-line p-4">
        <div className="flex items-start gap-3">
          <Bot size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold">Build courses with an AI assistant</h3>
            <p className="mt-0.5 text-[13px] text-ink-3">Connect Claude, ChatGPT or Codex, and ask it for a course: it builds it here, on brand, and you polish it in the editor.</p>
            <div className="mt-3 space-y-2">
              <Command text={mcp} />
              <button type="button" className="btn-ghost border border-line bg-white" onClick={() => onFinish("/settings/connections")} disabled={finishing}>
                Set up an AI connection
              </button>
            </div>
          </div>
        </div>
      </div>
      {error && <Note tone="error">{error}</Note>}
      <p className="text-[13px] text-ink-3">
        Questions later? The{" "}
        <Link href="/help" className="font-semibold text-ink-2 underline">
          help center
        </Link>{" "}
        covers every feature.
      </p>
    </Card>
  );
}
