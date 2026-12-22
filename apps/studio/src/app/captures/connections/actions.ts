"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cancelLive, checkConnection, ConnectionError, finishLive, mayManage, removeCredentials, saveCredentials, serverRecaptureOn, startLive, vetConnection } from "@/lib/app-connections";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export type ConnectionFormState = { error?: string; ok?: boolean };

const size = (v: FormDataEntryValue | null, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, n)) : fallback;
};

async function editor() {
  const user = await requireUser();
  if (user.role === "VIEWER") throw new ConnectionError("Viewers can't change app connections.");
  if (!(await serverRecaptureOn())) throw new ConnectionError("Server recapture is off for this organization. An owner can turn it on in Admin → Settings.");
  return user;
}

const message = (e: unknown) => (e instanceof ConnectionError ? e.message : (console.error("[connections]", e), "Something went wrong. Try again."));

/** Add an app connection, then go straight to signing it in. */
export async function createConnectionAction(_: ConnectionFormState, form: FormData): Promise<ConnectionFormState> {
  let id: string;
  try {
    const user = await editor();
    const name = String(form.get("name") ?? "").trim().slice(0, 120);
    if (!name) return { error: "Give the app a name, like “JumpCloud admin portal (training)”." };
    const { startUrl, allowedHosts } = await vetConnection(String(form.get("startUrl") ?? ""), String(form.get("allowedHosts") ?? ""));
    const c = await prisma.appConnection.create({
      data: { name, startUrl, allowedHosts, viewportWidth: size(form.get("width"), 800, 1920, 1280), viewportHeight: size(form.get("height"), 600, 1200, 800), createdById: user.id },
    });
    id = c.id;
    await audit(user, "connection.created", { type: "connection", id: c.id, label: name }, { startUrl, allowedHosts });
  } catch (e) {
    return { error: message(e) };
  }
  redirect(`/captures/connections/${id}?connect=1`);
}

export async function updateConnectionAction(_: ConnectionFormState, form: FormData): Promise<ConnectionFormState> {
  try {
    const user = await editor();
    const id = String(form.get("id") ?? "");
    const c = await prisma.appConnection.findUnique({ where: { id }, select: { createdById: true, startUrl: true, allowedHosts: true, credentialsById: true } });
    if (!c) return { error: "That app connection no longer exists." };
    if (!mayManage(user, c)) return { error: "Only an owner or whoever added this app can change it." };
    const name = String(form.get("name") ?? "").trim().slice(0, 120);
    if (!name) return { error: "Give the app a name." };
    const { startUrl, allowedHosts } = await vetConnection(String(form.get("startUrl") ?? ""), String(form.get("allowedHosts") ?? ""));
    // A different app or hosts: the saved session no longer fits, and the saved sign-in must never be typed into
    // a site its owner didn't save it for. Both are deleted.
    const moved = startUrl !== c.startUrl && new URL(startUrl).host !== new URL(c.startUrl).host;
    const hostsChanged = allowedHosts.join() !== c.allowedHosts.join();
    await prisma.appConnection.update({
      where: { id },
      data: {
        name,
        startUrl,
        allowedHosts,
        viewportWidth: size(form.get("width"), 800, 1920, 1280),
        viewportHeight: size(form.get("height"), 600, 1200, 800),
        ...((moved || hostsChanged) && { session: null, status: "new", connectedAt: null, connectedById: null, checkedAt: null, checkNote: "", remindedAt: null, credentials: null, credentialsAt: null, credentialsById: null, signInFailedAt: null }),
      },
    });
    await audit(user, "connection.updated", { type: "connection", id, label: name }, { startUrl, allowedHosts, sessionCleared: moved || hostsChanged, signInDeleted: (moved || hostsChanged) && !!c.credentialsById });
    revalidatePath(`/captures/connections/${id}`);
    return { ok: true };
  } catch (e) {
    return { error: message(e) };
  }
}

/** Delete a connection: its saved session goes at once; collections using it fall back to Chrome-only recapture. */
export async function deleteConnectionAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id") ?? "");
  const c = await prisma.appConnection.findUnique({ where: { id }, select: { createdById: true, name: true } });
  if (c && mayManage(user, c)) {
    await prisma.appConnection.delete({ where: { id } });
    await audit(user, "connection.deleted", { type: "connection", id, label: c.name });
  }
  redirect("/captures/connections");
}

export async function checkConnectionAction(id: string): Promise<{ status: string; note: string; autoSignedIn?: boolean; triedSavedSignIn?: boolean; error?: string }> {
  try {
    await editor();
    const r = await checkConnection(id);
    revalidatePath(`/captures/connections/${id}`);
    revalidatePath("/captures/connections");
    return r;
  } catch (e) {
    return { status: "new", note: "", error: message(e) };
  }
}

// ---- Live sign-in (the view's frames and input go through /api/captures/live/[liveId]) ----

export async function startLiveAction(connectionId: string, clean = false): Promise<{ liveId?: string; width?: number; height?: number; signedIn?: boolean; autoSignedIn?: boolean; note?: string; error?: string }> {
  try {
    const user = await editor();
    return await startLive(user, connectionId, clean === true);
  } catch (e) {
    return { error: message(e) };
  }
}

export async function finishLiveAction(liveId: string, force: boolean): Promise<{ saved?: boolean; url?: string; error?: string }> {
  try {
    const user = await editor();
    const r = await finishLive(user, liveId, force);
    if (r.saved) {
      const c = await prisma.appConnection.findUnique({ where: { id: r.connectionId }, select: { name: true } });
      await audit(user, "connection.signed-in", { type: "connection", id: r.connectionId, label: c?.name }, { forced: force });
      revalidatePath("/captures/connections");
      revalidatePath(`/captures/connections/${r.connectionId}`);
    }
    return { saved: r.saved, url: r.url };
  } catch (e) {
    return { error: message(e) };
  }
}

/** Capture what the live view shows into a collection (`collectionId`), or a new one (`newCollection`, its name). */
export async function captureLiveAction(liveId: string, to: { collectionId?: string; newCollection?: string; name?: string }): Promise<{ id?: string; name?: string; url?: string; collectionId?: string; missing?: number; error?: string }> {
  try {
    const user = await editor();
    let collectionId = String(to.collectionId ?? "");
    let made = false;
    if (!collectionId) {
      const name = String(to.newCollection ?? "").trim().slice(0, 200);
      if (!name) return { error: "Name the new collection." };
      collectionId = (await prisma.webCaptureCollection.create({ data: { name, createdById: user.id } })).id;
      made = true;
    }
    const { captureLive } = await import("@/lib/server-recapture");
    const r = await captureLive(user, liveId, { collectionId, name: String(to.name ?? "") }).catch((e) => ({ ok: false as const, error: message(e) }));
    if (!r.ok) {
      // Don't leave an empty collection behind for a capture that didn't work.
      if (made) await prisma.webCaptureCollection.delete({ where: { id: collectionId } }).catch(() => {});
      return { error: r.error };
    }
    if (made) await audit(user, "webcapture.collection-created", { type: "capture-collection", id: collectionId, label: String(to.newCollection) });
    revalidatePath(`/captures/${collectionId}`);
    return { id: r.id, name: r.name, url: r.url, collectionId, missing: r.missing };
  } catch (e) {
    return { error: message(e) };
  }
}

export async function cancelLiveAction(liveId: string): Promise<void> {
  const user = await requireUser();
  await cancelLive(user, liveId);
}

// ---- Saved sign-in (write-only: values are never sent back) ----

export async function saveSignInAction(_: ConnectionFormState, form: FormData): Promise<ConnectionFormState> {
  const id = String(form.get("id") ?? "");
  try {
    const user = await editor();
    await saveCredentials(user, id, { username: String(form.get("username") ?? ""), password: String(form.get("password") ?? ""), totp: String(form.get("totp") ?? "") });
    revalidatePath(`/captures/connections/${id}`);
    return { ok: true };
  } catch (e) {
    return { error: message(e) };
  }
}

export async function removeSignInAction(form: FormData): Promise<void> {
  const id = String(form.get("id") ?? "");
  const user = await editor();
  await removeCredentials(user, id);
  revalidatePath(`/captures/connections/${id}`);
}
