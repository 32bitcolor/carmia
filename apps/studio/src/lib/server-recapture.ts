/**
 * Server recapture, phase 2: recapture a screen from Carmia's server. The renderer opens the screen's address with
 * its collection's app connection (the saved session) and captures it with Carmia Capture's own serializer; the
 * files are stored like an extension upload, and the screen waits in recapture review exactly like a recapture
 * taken in Chrome (edits carried over, compare, keep or discard). Nothing changes until someone keeps it.
 *
 * A screen reached by clicking (an open menu or dialog) is reached the same way: each click recorded on the way is
 * found again and repeated, if it clearly only opens something. Otherwise the result says where it stopped and why.
 */
import { createHash } from "node:crypto";
import "@carmia/capture/server";
import { captureBlockedReason, parseHtml, pathTo, printOf, replaceUrls, type ElementPrint } from "@carmia/capture";
import { checkConnection, ConnectionError, mayManage, remindReconnect, renderLive, savedSignInAllowed, serverRecaptureOn, type Session } from "./app-connections";
import { audit } from "./audit";
import type { SessionUser } from "./auth";
import { open, seal } from "./capture";
import { editChain, type V } from "./capture-chain";
import { sameScreen } from "./capture-same";
import { createRecapture, recaptureSummary } from "./capture-recapture";
import type { ParsedUpload } from "./capture-upload";
import { addCapture, uploadPage } from "./capture-upload";
import { prisma } from "./db";
import type { AppConnection } from "@/generated/prisma/client";
import { activeOrgId } from "./org-context";
import { capturePolicy, getHtml, putAssetFile } from "./web-captures";

const RENDERER_URL = process.env.RENDERER_URL ?? "http://localhost:3300";
const FILE_MAX = 20 * 1024 * 1024;

/** Where the clicks on the way to a screen stopped: the step, why, and the page as it was (base64 JPEG). */
type Stopped = { step: number; why: string; label: string; picture: string | null };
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
      stopped?: undefined;
    }
  | { signedIn: true; stopped: Stopped };

export type ServerRecaptureResult =
  | { ok: true; id: string; unchanged?: boolean; carried: number; lost: number; total: number; missing: number; compareUrl: string }
  | Failed;

/** `picture`: where the way there stopped, as a stored capture file. */
type Failed = { ok: false; error: string; signedOut?: boolean; connectionId?: string; picture?: string };
type SignedIn = Extract<Rendered, { html: string }>;

/**
 * Open an address with a connection's session and capture it, signing in again with the saved sign-in if the app
 * has signed Carmia out. Keeps the refreshed session.
 */
async function openWithSession(conn: AppConnection, target: URL, viewport: { width: number; height: number }, scroll: { x: number; y: number } | null, way: { clicks: ElementPrint[]; expect: string[] } | null = null): Promise<SignedIn | Failed> {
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

  const render = async (session: Session): Promise<Rendered | { ok: false; error: string }> => {
    try {
      const res = await fetch(`${RENDERER_URL}/recapture`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-internal-secret": process.env.INTERNAL_SECRET ?? "" },
        body: JSON.stringify({ url: target.toString(), allowedHosts: conn.allowedHosts, session, viewport, scroll, ...(way?.clicks.length && way) }),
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
  if (r.stopped) {
    const picture = r.stopped.picture ? await keepPicture(conn.orgId, Buffer.from(r.stopped.picture, "base64")) : undefined;
    const n = way?.clicks.length ?? 1;
    return { ok: false, error: `Couldn't get to this screen${n > 1 ? ` (click ${r.stopped.step + 1} of ${n})` : ""}. ${r.stopped.why} Recapture it in Chrome.`, picture };
  }
  // A sliding session stays alive with use.
  if (r.session?.cookies?.length) await prisma.appConnection.update({ where: { id: conn.id }, data: { session: seal(r.session), checkedAt: new Date(), checkNote: "" } });
  return r;
}

/** A picture of where a recapture stopped, kept like a capture's files (so only this organization can see it). */
async function keepPicture(orgId: string, data: Buffer): Promise<string | undefined> {
  if (!data.length || data.length > FILE_MAX) return undefined;
  const sha = createHash("sha256").update(data).digest("hex");
  try {
    await putAssetFile(sha, data);
    await prisma.webCaptureAsset.upsert({ where: { orgId_sha256: { orgId, sha256: sha } }, create: { sha256: sha, mime: "image/jpeg", bytes: data.length }, update: {} });
    return sha;
  } catch {
    return undefined;
  }
}

/** The clicks that led to a screen, as what to look for on the app now, and the screen's words as they were. */
async function wayTo(cap: { id: string; collectionId: string }, page: string): Promise<{ clicks: ElementPrint[]; expect: string[] } | null> {
  const all = await prisma.webCapture.findMany({ where: { collectionId: cap.collectionId, kind: "web" }, select: { id: true, url: true, click: true, createdAt: true, createdById: true } });
  const click = (c: unknown) => (c && typeof c === "object" && typeof (c as { cf?: unknown }).cf === "string" ? { cf: (c as { cf: string }).cf } : null);
  const path = pathTo(cap.id, all.map((s) => ({ id: s.id, url: s.url, click: click(s.click), at: s.createdAt.getTime(), by: s.createdById })));
  if (!path?.clicks.length) return null;
  const clicks: ElementPrint[] = [];
  for (const c of path.clicks) {
    const s = await prisma.webCapture.findUnique({ where: { id: c.screen }, select: { version: true, versions: { select: { n: true, source: true, htmlKey: true, baseKey: true, ops: true } } } });
    const html = s && (await getHtml(editChain(s.versions as V[], s.version).baseKey));
    const print = html ? printOf(parseHtml(html), c.cf) : null;
    // A step that can't be followed: the address alone is the best there is.
    if (!print) return null;
    clicks.push(print);
  }
  const doc = parseHtml(page);
  for (const el of Array.from(doc.querySelectorAll("script, style, noscript, head"))) el.remove();
  // Text node by text node: textContent runs neighbors together ("ActionsDetails").
  const text: string[] = [];
  const collect = (n: Node) => (n.nodeType === 3 ? void text.push(n.nodeValue ?? "") : Array.from(n.childNodes).forEach(collect));
  if (doc.documentElement) collect(doc.documentElement);
  const expect = [...new Set(text.join(" ").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1))].slice(0, 4000);
  return { clicks, expect };
}

/** Store what the browser captured: files first (as an extension upload stores them), then the page, cleaned. */
async function store(user: SessionUser, r: Pick<SignedIn, "url" | "title" | "viewport" | "html" | "scroll" | "files">): Promise<{ u: ParsedUpload; page: string } | null> {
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
  if (page instanceof Response) return null;
  return { u, page };
}

export type ServerCaptureResult = { ok: true; id: string; name: string; collectionId: string; missing: number; url: string } | Failed;
type Target = { collectionId: string; name?: string };

/** The collection a server capture goes into: one that uses this app, or none yet (then it does from now on). */
async function collectionFor(conn: { id: string; name: string }, collectionId: string) {
  const col = await prisma.webCaptureCollection.findUnique({ where: { id: collectionId }, select: { id: true, name: true, viewportWidth: true, viewportHeight: true, appConnectionId: true } });
  if (!col) return { ok: false as const, error: "That collection doesn't exist any more." };
  if (col.appConnectionId && col.appConnectionId !== conn.id) return { ok: false as const, error: `“${col.name}” uses another app connection. Choose a collection for ${conn.name}, or make a new one.` };
  return col;
}

async function saveNew(user: SessionUser, conn: { id: string; name: string }, col: { id: string; viewportWidth: number; viewportHeight: number; appConnectionId: string | null }, r: Parameters<typeof store>[1] & { missing: number }, name: string, via: string): Promise<ServerCaptureResult> {
  const blocked = captureBlockedReason(r.url, await capturePolicy(await activeOrgId()));
  if (blocked) return { ok: false, error: blocked };
  const stored = await store(user, r);
  if (!stored) return { ok: false, error: "That screen couldn't be saved." };
  const title = name.trim().slice(0, 200) || stored.u.title;
  const made = await addCapture(user.id, col, stored.u, stored.page, title);
  if (!col.appConnectionId) await prisma.webCaptureCollection.update({ where: { id: col.id }, data: { appConnectionId: conn.id } });
  await audit(user, "webcapture.server-captured", { type: "capture", id: made.id, label: title }, { connection: conn.name, via, missingFiles: r.missing });
  return { ok: true, id: made.id, name: title || `Screen ${made.position}`, collectionId: col.id, missing: r.missing, url: `/captures/${col.id}/${made.id}` };
}

/**
 * Capture a new screen by its address, with an app connection's session. The page is seen as the connected account,
 * so only for people trusted with it: whoever manages the connection, or whose account it is.
 */
export async function captureFromServer(user: SessionUser, connectionId: string, address: string, to: Target): Promise<ServerCaptureResult> {
  if (user.role === "VIEWER") return { ok: false, error: "Viewers can't capture screens." };
  if (!(await serverRecaptureOn())) return { ok: false, error: "Server recapture is off for this organization." };
  const conn = await prisma.appConnection.findUnique({ where: { id: connectionId } });
  if (!conn) return { ok: false, error: "That app connection doesn't exist." };
  if (!mayManage(user, conn) && conn.connectedById !== user.id) return { ok: false, error: `Only an owner, or whoever added or signed in ${conn.name}, can capture new screens with it.` };
  let target: URL;
  try {
    target = new URL(address);
  } catch {
    return { ok: false, error: "Give the screen's full address, starting with https://." };
  }
  const blocked = captureBlockedReason(target.toString(), await capturePolicy(await activeOrgId()));
  if (blocked) return { ok: false, error: blocked };
  const col = await collectionFor(conn, to.collectionId);
  if ("ok" in col) return col;
  const r = await openWithSession(conn, target, { width: col.viewportWidth || conn.viewportWidth, height: col.viewportHeight || conn.viewportHeight }, null);
  if ("ok" in r) return r;
  return saveNew(user, conn, col, r, to.name ?? "", "address");
}

/** Capture what the person's live view shows right now (an open menu or dialog included) as a new screen. */
export async function captureLive(user: SessionUser, liveId: string, to: Target): Promise<ServerCaptureResult> {
  if (user.role === "VIEWER") return { ok: false, error: "Viewers can't capture screens." };
  if (!(await serverRecaptureOn())) return { ok: false, error: "Server recapture is off for this organization." };
  const { connectionId, rendered: r } = await renderLive<Rendered>(user, liveId);
  if (!r.signedIn || r.stopped) return { ok: false, error: "This looks like a sign-in page, not a screen of the app, so it wasn't captured." };
  const conn = await prisma.appConnection.findUnique({ where: { id: connectionId }, select: { id: true, name: true } });
  if (!conn) return { ok: false, error: "That app connection no longer exists." };
  const col = await collectionFor(conn, to.collectionId);
  if ("ok" in col) return col;
  return saveNew(user, conn, col, r, to.name ?? "", "live view");
}

/** The screens a collection can recapture from the server: web captures, in order. */
export async function serverRecapturable(collectionId: string) {
  return prisma.webCapture.findMany({ where: { collectionId, kind: "web" }, orderBy: { position: "asc" }, select: { id: true, name: true, position: true } });
}

/** `skipSame`: a screen that hasn't changed isn't put up for review; it's only noted that it was checked. */
export async function recaptureFromServer(user: SessionUser, captureId: string, opts: { skipSame?: boolean } = {}): Promise<ServerRecaptureResult> {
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
  const old = (await getHtml(chain.baseKey)) ?? "";
  const rootCf = /<html[^>]*\sdata-cf="(\d+)"/.exec(old)?.[1];
  const rootScroll = (cap.scroll as { cf: string; x: number; y: number }[]).find((s) => s.cf === rootCf);

  const r = await openWithSession(conn, target, { width: vp.width ?? conn.viewportWidth, height: vp.height ?? conn.viewportHeight }, rootScroll ?? null, await wayTo(cap, old));
  if ("ok" in r) return r;
  const stored = await store(user, r);
  if (!stored) return { ok: false, error: "That screen couldn't be saved." };
  const { u, page } = stored;
  if (opts.skipSame && old && sameScreen(old, page)) {
    await prisma.webCapture.update({ where: { id: cap.id }, data: { checkedAt: new Date() } });
    return { ok: true, id: cap.id, unchanged: true, carried: 0, lost: 0, total: 0, missing: r.missing, compareUrl: `/captures/${cap.collectionId}/${cap.id}` };
  }
  const p = await createRecapture({ id: user.id, name: user.name }, cap.id, u, page);
  await audit(user, "webcapture.recaptured", { type: "capture", id: cap.id }, { from: "server", connection: conn.name, carried: p.ops.length, lost: p.lost.length, missingFiles: r.missing });
  const s = recaptureSummary(p);
  return { ok: true, id: cap.id, carried: s.edits.carried, lost: s.edits.lost.length, total: s.edits.total, missing: r.missing, compareUrl: `/captures/${cap.collectionId}/${cap.id}/recapture` };
}

export { ConnectionError };
