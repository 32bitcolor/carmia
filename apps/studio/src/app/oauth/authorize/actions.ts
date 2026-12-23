"use server";

import { redirect } from "next/navigation";
import { requireUser, switchOrg } from "@/lib/auth";
import { prisma, rootPrisma } from "@/lib/db";
import { CODE_TTL_MS, newCode } from "@/lib/oauth";
import { sha256 } from "@/lib/hash";

async function validated(form: FormData) {
  const clientId = String(form.get("client_id") ?? "");
  const redirectUri = String(form.get("redirect_uri") ?? "");
  const client = await rootPrisma.oAuthClient.findUnique({ where: { id: clientId } });
  // Never redirect anywhere that isn't registered for this client.
  if (!client || !client.redirectUris.includes(redirectUri)) throw new Error("Invalid client or redirect URI.");
  return { client, redirectUri, state: String(form.get("state") ?? ""), challenge: String(form.get("code_challenge") ?? "") };
}

const withParams = (uri: string, params: Record<string, string>) => {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  return u.toString();
};

export async function approveAction(form: FormData) {
  const user = await requireUser();
  const { client, redirectUri, state, challenge } = await validated(form);
  if (!challenge && !client.secretHash) throw new Error("Missing PKCE code_challenge.");
  // A gateway client only connects to the organization that added it.
  if (client.orgId && client.orgId !== user.orgId) throw new Error("This app is connected to another organization.");
  const code = newCode();
  await prisma.oAuthCode.create({ data: { codeHash: sha256(code), clientId: client.id, userId: user.id, redirectUri, codeChallenge: challenge, expiresAt: new Date(Date.now() + CODE_TTL_MS) } });
  redirect(withParams(redirectUri, { code, state }));
}

export async function denyAction(form: FormData) {
  await requireUser();
  const { redirectUri, state } = await validated(form);
  redirect(withParams(redirectUri, { error: "access_denied", error_description: "The user declined access.", state }));
}

/** Connect the app to another of this person's organizations: switch, then show the same consent again. */
export async function switchForConsentAction(form: FormData) {
  const user = await requireUser();
  const back = String(form.get("back") ?? "");
  if (!back.startsWith("/oauth/authorize?")) throw new Error("Invalid return address.");
  const orgId = String(form.get("orgId") ?? "");
  if (orgId && orgId !== user.orgId) await switchOrg(user, orgId);
  redirect(back);
}
