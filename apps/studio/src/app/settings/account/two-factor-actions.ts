"use server";

import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sessionUser } from "@/lib/auth";
import { accountLimitedTo } from "@/lib/members";
import { orgSettings } from "@/lib/org";
import { grouped, otpauthUri } from "@/lib/totp";
import { TwoFactorError, confirmApp, confirmPasskey, finishPasskey, newRecoveryCodes, removeStep, renamePasskey, startApp, startPasskey, turnOff, type Identity } from "@/lib/two-factor";

type Fail = { error: string };
/** The password, and a code or a passkey's answer. */
export type Who = { password: string; code?: string; passkey?: AuthenticationResponseJSON };
const identity = (w: Who): Identity => ({ password: String(w.password ?? "").slice(0, 300), proof: w.passkey ? { passkey: w.passkey } : { code: String(w.code ?? "").slice(0, 100) } });
/** Also someone who must set two-factor up before anything else opens (see currentUser). */
async function me() {
  const s = await sessionUser();
  if (!s) redirect("/login");
  // The page doesn't offer these to them.
  if (await accountLimitedTo(s.user)) redirect("/settings/account?tab=security");
  return s.user;
}
/** How this Carmia is named in an authenticator app or a passkey prompt. */
const carmiaName = async () => {
  const org = (await orgSettings()).name;
  return org === "Carmia" ? "Carmia" : `Carmia (${org})`;
};

/** Expected problems come back as a message; anything else is a real error. */
async function attempt<T>(fn: () => Promise<T>): Promise<T | Fail> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof TwoFactorError) return { error: e.message };
    throw e;
  }
}

/** Ask the browser for a passkey before changing these settings. */
export async function askConfirmAction() {
  return confirmPasskey(await me());
}

export type AppKey = { qr: string; key: string; uri: string };
export async function startAppAction(who: Who): Promise<AppKey | Fail> {
  const user = await me();
  return attempt(async () => {
    const secret = await startApp(user, identity(who));
    const uri = otpauthUri(secret, user.email, await carmiaName());
    return { qr: await QRCode.toDataURL(uri, { margin: 2, width: 400, errorCorrectionLevel: "M" }), key: grouped(secret), uri };
  });
}

export async function confirmAppAction(code: string): Promise<{ recovery: string[] | null } | Fail> {
  const user = await me();
  return attempt(() => confirmApp(user, String(code).slice(0, 100)));
}

export async function startPasskeyAction(who: Who) {
  const user = await me();
  return attempt(async () => ({ options: await startPasskey(user, identity(who), await carmiaName()) }));
}

export async function finishPasskeyAction(answer: RegistrationResponseJSON, name: string): Promise<{ recovery: string[] | null } | Fail> {
  const user = await me();
  return attempt(() => finishPasskey(user, answer, String(name)));
}

export async function renamePasskeyAction(id: string, name: string) {
  await renamePasskey(await me(), String(id), String(name));
  revalidatePath("/settings/account");
}

export async function newRecoveryCodesAction(who: Who): Promise<{ recovery: string[] } | Fail> {
  const user = await me();
  return attempt(async () => ({ recovery: await newRecoveryCodes(user, identity(who)) }));
}

export async function removeStepAction(who: Who, what: { app: true } | { passkey: string }): Promise<{ off: boolean } | Fail> {
  const user = await me();
  return attempt(() => removeStep(user, identity(who), "passkey" in what ? { passkey: String(what.passkey) } : { app: true }));
}

export async function turnOffAction(who: Who): Promise<{ ok: true } | Fail> {
  const user = await me();
  return attempt(async () => (await turnOff(user, identity(who)), { ok: true as const }));
}
