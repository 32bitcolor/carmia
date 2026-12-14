import { Check, Clock, Loader2 } from "lucide-react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Logo } from "@/components/AuthCard";
import { requestByToken, signupEnabled } from "@/lib/tenants";

export const metadata = { title: "Your CourseForge request", robots: { index: false } };

const STEPS = [
  { id: "asked", label: "Request received" },
  { id: "approved", label: "Approved" },
  { id: "ready", label: "Ready to use" },
] as const;

export default async function StatusPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ new?: string }> }) {
  await connection();
  if (!signupEnabled()) notFound();
  const r = await requestByToken((await params).token);
  if (!r) notFound();
  const fresh = (await searchParams).new === "1";
  const reached = r.status === "READY" ? 3 : ["APPROVED", "PROVISIONING", "FAILED"].includes(r.status) ? 2 : 1;
  const declined = r.status === "REJECTED";
  const gone = r.status === "REMOVED" || r.status === "REMOVING";
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center gap-2.5">
          <Logo />
          <span className="text-[15px] font-bold tracking-tight">CourseForge</span>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{declined ? "We can't set this one up" : r.status === "READY" ? "Your CourseForge is ready" : "Your CourseForge request"}</h1>
        <p className="mt-1.5 text-sm text-ink-3">
          {r.orgName} · <span className="font-semibold text-ink-2">{r.host}</span>
        </p>
        {fresh && !declined && r.status === "PENDING" && (
          <p role="status" className="mt-5 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            Thanks, {r.name}. We've emailed you a link to this page: bookmark it to check on your request.
          </p>
        )}
        {declined ? (
          <div className="mt-6 space-y-2 text-sm text-ink-2">
            <p>Sorry, we've declined this request.</p>
            {r.reason && <p className="rounded-lg bg-canvas px-3 py-2">{r.reason}</p>}
          </div>
        ) : gone ? (
          <p className="mt-6 text-sm text-ink-2">This CourseForge has been removed.</p>
        ) : (
          <>
            <ol className="mt-7 space-y-3" aria-label="Progress">
              {STEPS.map((s, i) => {
                const done = i < reached;
                const now = i === reached;
                return (
                  <li key={s.id} className="flex items-center gap-3 text-sm" aria-current={now ? "step" : undefined}>
                    <span className={`grid size-7 place-items-center rounded-full ${done ? "bg-emerald-600 text-white" : now ? "bg-accent/10 text-accent" : "bg-canvas text-ink-3"}`} aria-hidden>
                      {done ? <Check size={15} /> : now ? (i === 2 ? <Loader2 size={15} className="animate-spin" /> : <Clock size={15} />) : <span className="text-[12px] font-bold">{i + 1}</span>}
                    </span>
                    <span className={done ? "font-semibold" : now ? "font-semibold text-ink" : "text-ink-3"}>
                      {s.label}
                      <span className="sr-only">{done ? " (done)" : now ? " (in progress)" : ""}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="mt-6 text-sm text-ink-2">
              {r.status === "PENDING"
                ? "We review each request by hand, usually within a day. You'll get an email when it's approved."
                : r.status === "READY"
                  ? "Create the owner account for your CourseForge. Then invite your team from Admin → Members."
                  : r.status === "FAILED"
                    ? "Setting it up hit a problem. We've been told and will sort it out; there's nothing you need to do."
                    : "It's approved and being set up. This usually takes a few minutes: we'll email you when it's ready."}
            </p>
            {r.setupUrl && (
              <div className="mt-5 space-y-2">
                <a href={r.setupUrl} className="btn-primary w-full justify-center">
                  Create your owner account
                </a>
                <p className="text-center text-[12.5px] text-ink-3">
                  Already done that?{" "}
                  <a href={`${r.url}/login`} className="font-semibold text-ink underline underline-offset-2">
                    Sign in at {r.host}
                  </a>
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
