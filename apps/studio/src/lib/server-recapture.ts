/**
 * Server recapture, phase 2: recapture a screen from Carmia's server. The renderer opens the screen's address with
 * its collection's app connection (the saved session) and captures it with Carmia Capture's own serializer; the
 * files are stored like an extension upload, and the screen waits in recapture review exactly like a recapture
 * taken in Chrome (edits carried over, compare, keep or discard). Nothing changes until someone keeps it.
 *
 * By address only for now: a screen reached by clicking (an open menu or dialog) comes back as the page without
 * it, which the review shows. Recorded paths are phase 3.
 */
import { createHash } from "node:crypto";
import { captureBlockedReason, replaceUrls } from "@carmia/capture";
import { checkConnection, ConnectionError, remindReconnect, savedSignInAllowed, serverRecaptureOn, type Session } from "./app-connections";
import { audit } from "./audit";
import type { SessionUser } from "./auth";
import { open, seal } from "./capture";
import { editChain } from "./capture-chain";
import { createRecapture, recaptureSummary } from "./capture-recapture";
import type { ParsedUpload } from "./capture-upload";
import { uploadPage } from "./capture-upload";
import { prisma } from "./db";
import { activeOrgId } from "./org-context";
import { capturePolicy, getHtml, putAssetFile } from "./web-captures";

const RENDERER_URL = process.env.RENDERER_URL ?? "http://localhost:3300";
const FILE_MAX = 20 * 1024 * 1024;

type Rendered =
  | { signedIn: false; url: string }
  | {
      signedIn: true;
      url: string;
      title: string;
      viewport: { width: number; height: number; dpr: number };
      html: string;
      scroll: { cf: string; x: number; y: number }[];
      files: { url: string; mime: string; data: string }[];
      missing: number;
      session: Session;
    };

export type ServerRecaptureResult =
  | { ok: true; id: string; carried: number; lost: number; total: number; missing: number; compareUrl: string }
  | { ok: false; error: string; signedOut?: boolean; connectionId?: string };

/** The screens a collection can recapture from the server: web captures, in order. */
export async function serverRecapturable(collectionId: string) {
  return prisma.webCapture.findMany({ where: { collectionId, kind: "web" }, orderBy: { position: "asc" }, select: { id: true, name: true, position: true } });
}

export async function recaptureFromServer(user: SessionUser, captureId: string): Promise<ServerRecaptureResult> {
  if (user.role === "VIEWER") return { ok: false, error: "Viewers can't recapture screens." };
  if (!(await serverRecaptureOn())) return { ok: false, error: "Server recapture is off for this organization." };
  const cap = await prisma.webCapture.findUnique({
    where: { id: captureId },
    select: {
      id: true,
      url: true,
      kind: true,
      viewport: true,
      scroll: true,
      version: true,
      collectionId: true,
      versions: { select: { n: true, source: true, htmlKey: true, baseKey: true, ops: true } },
      collection: { select: { appConnection: true } },
    },
  });
  if (!cap) return { ok: false, error: "That screen isn't in Carmia any more." };
  if (cap.kind !== "web") return { ok: false, error: "Screenshots can't be recaptured from the server. Recapture them in Chrome." };
  const conn = cap.collection.appConnection;
  if (!conn) return { ok: false, error: "Choose this collection's app first (Server recapture, on the collection's page)." };
  // A saved sign-in (when the organization allows them) signs the app in again by itself instead of stopping.
  const canSignIn = !!conn.credentials && (await savedSignInAllowed());
  const signInAgain = async (): Promise<string | null> => {
    const c = await checkConnection(conn.id, new Date(), false);
    if (c.status !== "connected") return null;
    return (await prisma.appConnection.findUnique({ where: { id: conn.id }, select: { session: true } }))?.session ? "ok" : null;
  };
  const sessionNow = async () => open<Session>((await prisma.appConnection.findUnique({ where: { id: conn.id }, select: { session: true } }))?.session ?? null);
  let session = conn.status === "connected" ? open<Session>(conn.session) : null;
  let signedInNow = false;
  if (!session && canSignIn && (await signInAgain())) (session = await sessionNow()), (signedInNow = true);
  if (!session) return { ok: false, error: `${conn.name} isn't signed in.${canSignIn ? " Its saved sign-in didn't work either." : ""} Reconnect it, then try again.`, signedOut: true, connectionId: conn.id };

  let target: URL;
  try {
    target = new URL(cap.url);
  } catch {
    return { ok: false, error: "This screen has no address to open." };
  }
  const blocked = captureBlockedReason(target.toString(), await capturePolicy(await activeOrgId()));
  if (blocked) return { ok: false, error: blocked };

  // The page's own scroll position (recorded against its <html> element) is restored; inner panels aren't (yet).
  const vp = cap.viewport as { width?: number; height?: number };
  const chain = editChain(cap.versions, cap.version);
  const rootCf = /<html[^>]*\sdata-cf="(\d+)"/.exec((await getHtml(chain.baseKey)) ?? "")?.[1];
  const rootScroll = (cap.scroll as { cf: string; x: number; y: number }[]).find((s) => s.cf === rootCf);

  const render = async (session: Session): Promise<Rendered | { ok: false; error: string }> => {
    try {
      const res = await fetch(`${RENDERER_URL}/recapture`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-internal-secret": process.env.INTERNAL_SECRET ?? "" },
        body: JSON.stringify({ url: target.toString(), allowedHosts: conn.allowedHosts, session, viewport: { width: vp.width ?? conn.viewportWidth, height: vp.height ?? conn.viewportHeight }, scroll: rootScroll ?? null }),
        signal: AbortSignal.timeout(180_000),
      });
      const text = await res.text();
      if (!res.ok) return { ok: false, error: text.slice(0, 400) || `The browser service answered ${res.status}.` };
      return JSON.parse(text) as Rendered;
    } catch (e) {
      return { ok: false, error: e instanceof Error && e.name === "TimeoutError" ? "The app took too long to load." : "Carmia's browser service isn't answering. Try again in a minute." };
    }
  };
  let r = await render(session);
  if ("ok" in r) return r;
  // Signed out mid-way: with a saved sign-in, sign in again and try once more.
  if (!r.signedIn && canSignIn && !signedInNow && (await signInAgain())) {
    const fresh = await sessionNow();
    if (fresh) {
      r = await render(fresh);
      if ("ok" in r) return r;
    }
  }

  if (!r.signedIn && canSignIn) {
    // checkConnection has already marked it signed out, noted why and sent Reconnect.
    return { ok: false, error: `${conn.name} signed Carmia out, and its saved sign-in didn't work. Reconnect it, then try again.`, signedOut: true, connectionId: conn.id };
  }
  if (!r.signedIn) {
    let where = r.url;
    try {
      where = new URL(r.url).host + new URL(r.url).pathname;
    } catch {}
    await prisma.appConnection.update({ where: { id: conn.id }, data: { status: "expired", checkedAt: new Date(), checkNote: `Signed out: the app showed a sign-in page (${where}).` } });
    await remindReconnect(conn.id, new Date());
    return { ok: false, error: `${conn.name} signed Carmia out. Reconnect it, then try again.`, signedOut: true, connectionId: conn.id };
  }

  // Files, stored as an extension upload stores them, then referred to as cf-asset:<sha256>.
  const map = new Map<string, string>();
  for (const f of r.files) {
    const data = Buffer.from(f.data, "base64");
    if (!data.length || data.length > FILE_MAX) continue;
    const sha = createHash("sha256").update(data).digest("hex");
    try {
      await putAssetFile(sha, data);
    } catch {
      continue;
    }
    await prisma.webCaptureAsset.upsert({ where: { orgId_sha256: { orgId: user.orgId, sha256: sha } }, create: { sha256: sha, mime: f.mime.slice(0, 100), bytes: data.length }, update: {} });
    map.set(f.url, `cf-asset:${sha}`);
  }
  const u: ParsedUpload = {
    kind: "web",
    rawHtml: replaceUrls(r.html, map),
    imageSha: null,
    url: r.url.slice(0, 4000),
    title: r.title.trim().slice(0, 300),
    viewport: { width: r.viewport.width, height: r.viewport.height, dpr: r.viewport.dpr || 1 },
    click: null,
    clickCf: null,
    scroll: r.scroll,
  };
  const page = await uploadPage(u);
  if (page instanceof Response) return { ok: false, error: "That screen couldn't be saved." };
  const p = await createRecapture({ id: user.id, name: user.name }, cap.id, u, page);
  // A sliding session stays alive with use.
  if (r.session?.cookies?.length) await prisma.appConnection.update({ where: { id: conn.id }, data: { session: seal(r.session), checkedAt: new Date(), checkNote: "" } });
  await audit(user, "webcapture.recaptured", { type: "capture", id: cap.id }, { from: "server", connection: conn.name, carried: p.ops.length, lost: p.lost.length, missingFiles: r.missing });
  const s = recaptureSummary(p);
  return { ok: true, id: cap.id, carried: s.edits.carried, lost: s.edits.lost.length, total: s.edits.total, missing: r.missing, compareUrl: `/captures/${cap.collectionId}/${cap.id}/recapture` };
}

export { ConnectionError };
