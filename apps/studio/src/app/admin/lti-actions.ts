"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { addPlatform, createRegistrationLink, removePlatform, reconnectPlatform } from "@/lib/lti";

export type LtiState = { error?: string; link?: { url: string; expiresAt: string }; added?: string } | undefined;

export async function ltiRegistrationLinkAction(): Promise<LtiState> {
  try {
    const r = await createRegistrationLink(await requireUser());
    return { link: { url: r.url, expiresAt: r.expiresAt.toISOString() } };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function addLtiPlatformAction(_: LtiState, form: FormData): Promise<LtiState> {
  const f = (k: string) => String(form.get(k) ?? "");
  try {
    const row = await addPlatform(await requireUser(), { name: f("name"), issuer: f("issuer"), clientId: f("clientId"), deploymentId: f("deploymentId"), authLoginUrl: f("authLoginUrl"), authTokenUrl: f("authTokenUrl"), jwksUrl: f("jwksUrl") });
    revalidatePath("/admin/lti");
    return { added: row.name };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function removeLtiPlatformAction(form: FormData) {
  await removePlatform(await requireUser(), String(form.get("id")));
  revalidatePath("/admin/lti");
}
export async function reconnectLtiPlatformAction(form: FormData) {
  await reconnectPlatform(await requireUser(), String(form.get("id")));
  revalidatePath("/admin/lti");
}
