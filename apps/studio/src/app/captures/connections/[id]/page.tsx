import { ConfirmButton } from "@/components/ConfirmButton";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { CheckNow, ConnectionForm } from "@/components/captures/ConnectionForm";
import { LiveSignIn } from "@/components/captures/LiveSignIn";
import { SavedSignIn } from "@/components/captures/SavedSignIn";
import { connectionState, mayManage, savedSignInAllowed, serverRecaptureOn, type Credentials } from "@/lib/app-connections";
import { open } from "@/lib/secrets";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { timeAgo } from "@/lib/format";
import { deleteConnectionAction } from "../actions";

export const metadata = { title: "App connection · Captures" };

const TONE = { ok: "border-emerald-200 bg-emerald-50", warn: "border-amber-300 bg-amber-50", off: "border-line bg-white" } as const;

export default async function ConnectionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ connect?: string; saved?: string; collection?: string }> }) {
  const user = await requireUser();
  if (user.role === "VIEWER" || !(await serverRecaptureOn())) notFound();
  const { id } = await params;
  const sp = await searchParams;
  const c = await prisma.appConnection.findUnique({
    where: { id },
    include: { createdBy: { select: { name: true } }, collections: { where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } } },
  });
  if (!c) notFound();
  const by = c.connectedById ? await prisma.user.findUnique({ where: { id: c.connectedById }, select: { name: true } }) : null;
  const st = connectionState(c);
  const manage = mayManage(user, c);
  const signInAllowed = await savedSignInAllowed();
  // Only whether a sign-in is saved, and whether it has an authenticator secret: never the values.
  const creds = signInAllowed && c.credentials ? open<Credentials>(c.credentials) : null;
  const credsBy = creds && c.credentialsById ? await prisma.user.findUnique({ where: { id: c.credentialsById }, select: { name: true } }) : null;
  return (
    <AppShell user={user} active="captures">
      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <Link href="/captures/connections" className="text-sm text-ink-2 hover:underline">
            App connections
          </Link>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight">{c.name}</h1>
          <p className="mt-1 text-sm text-ink-3">
            {c.startUrl} · added by {c.createdBy.name}
          </p>
        </div>

        <section className={`space-y-3 rounded-2xl border p-5 ${TONE[st.tone]}`} aria-labelledby="state-h">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="state-h" className="font-semibold">
                {st.label}
              </h2>
              <p className="text-[13px] text-ink-2">
                {c.status === "new" && (creds ? "A sign-in is saved: Carmia uses it the next time it checks, or now with the button." : "Sign in once so Carmia's server browser can open this app.")}
                {c.status !== "new" && c.connectedAt && `Signed in ${timeAgo(c.connectedAt)}${c.autoSignedInAt && +c.autoSignedInAt === +c.connectedAt ? " by Carmia, with the saved sign-in" : by ? ` by ${by.name}` : ""}.`}
                {c.checkedAt && ` Checked ${timeAgo(c.checkedAt)}.`}
                {c.checkNote && ` ${c.checkNote}`}
              </p>
              {sp.saved && c.status === "connected" && (
                <p role="status" className="mt-1 text-[13px] font-medium text-emerald-800">
                  Signed in and saved. Carmia checks the session every day and tells you if the app signs it out.
                </p>
              )}
            </div>
            {(c.status !== "new" || creds) && manage && <CheckNow id={c.id} label={c.status === "new" ? "Sign in with saved sign-in" : "Check now"} />}
          </div>
          {manage ? (
            <LiveSignIn key={c.id} connectionId={c.id} appName={c.name} autoStart={sp.connect === "1"} collections={c.collections} collectionId={sp.collection} signedIn={c.status === "connected"} savedSignIn={!!creds && c.credentialsById === user.id && !c.signInFailedAt} />
          ) : (
            <p className="text-[13px] text-ink-2">Only an owner or {c.createdBy.name} can sign this app in.</p>
          )}
        </section>

        {signInAllowed && manage && (
          <section className="card space-y-3 p-5" aria-labelledby="signin-h">
            <div>
              <h2 id="signin-h" className="font-semibold">
                Saved sign-in <span className="font-normal text-ink-3">(optional)</span>
              </h2>
              <p className="mt-1 max-w-3xl text-[13px] text-ink-2">
                With a saved sign-in, Carmia signs in again by itself when the session ends, so recaptures don't stop for Reconnect. It types only into secure (https) pages on this app's sites, and only for a username, password and six-digit code; single sign-on through another site, push approval or a CAPTCHA still need you to sign in above. Use an account made for capturing, with only the access screenshots need: whoever controls this Carmia server could use it. Saved values are encrypted and never shown again, and every automatic sign-in is in the audit log.
              </p>
            </div>
            <SavedSignIn id={c.id} saved={!!creds} mine={c.credentialsById === user.id} hasAuthenticator={!!creds?.totp} savedNote={creds && c.credentialsAt ? `Saved ${timeAgo(c.credentialsAt)}${credsBy ? ` by ${credsBy.name}` : ""}${c.autoSignedInAt ? `; last used ${timeAgo(c.autoSignedInAt)}` : ""}.` : ""} />
          </section>
        )}

        <section className="card space-y-2 p-5" aria-labelledby="used-h">
          <h2 id="used-h" className="font-semibold">
            Used by
          </h2>
          {c.collections.length ? (
            <ul className="list-disc pl-5 text-sm">
              {c.collections.map((col) => (
                <li key={col.id}>
                  <Link href={`/captures/${col.id}`} className="hover:underline">
                    {col.name}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-2">No capture collections yet. Choose this app on a collection's page to recapture its screens from the server.</p>
          )}
        </section>

        {manage && (
          <section className="card space-y-4 p-5" aria-labelledby="edit-h">
            <h2 id="edit-h" className="font-semibold">
              Settings
            </h2>
            <ConnectionForm connection={{ id: c.id, name: c.name, startUrl: c.startUrl, allowedHosts: c.allowedHosts.join(", "), width: c.viewportWidth, height: c.viewportHeight }} />
            <p className="text-[12.5px] text-ink-3">Changing the app's site or sites signs it out and deletes its saved sign-in (they belong to the old ones).</p>
            <div className="border-t border-line pt-4">
              <ConfirmButton label="Delete connection and its session" className="btn-ghost h-9 border border-red-200 px-3 text-[13px] text-red-700 hover:bg-red-50" title={`Delete the connection to ${c.name}?`} confirm="Delete connection" action={deleteConnectionAction} fields={{ id: c.id }}>
                <p>
                  Carmia&apos;s server is signed out of {c.name}{creds ? ", and the saved sign-in is deleted" : ""}.
                  {c.collections.length > 0 && ` It can't recapture the screens in ${c.collections.length === 1 ? `“${c.collections[0]!.name}”` : `these ${c.collections.length} collections`} any more, on a schedule or by hand:`}
                </p>
                {c.collections.length > 1 && (
                  <ul className="max-h-32 list-disc overflow-y-auto pl-5 text-ink">
                    {c.collections.map((x) => (
                      <li key={x.id}>{x.name}</li>
                    ))}
                  </ul>
                )}
                <p>The screens themselves stay. This can&apos;t be undone: to use the app again, add it and sign in.</p>
              </ConfirmButton>
            </div>
          </section>
        )}
      </main>
    </AppShell>
  );
}
