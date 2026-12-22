"use server";

import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { orgSettings } from "@/lib/org";
import { grouped, otpauthUri } from "@/lib/totp";
import { TwoFactorError, confirmApp, newRecoveryCodes, startApp, turnOff } from "@/lib/two-factor";

type Fail = { error: string };
const field = (form: FormData, name: string) => String(form.get(name) ?? "").slice(0, 300);

/** Expected problems come back as a message; anything else is a real error. */
async function attempt<T>(fn: () => Promise<T>): Promise<T | Fail> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof TwoFactorError) return { error: e.message };
    throw e;
  }
}

export type AppKey = { qr: string; key: string; uri: string };

export async function startAppAction(form: FormData): Promise<AppKey | Fail> {
  const user = await requireUser();
  return attempt(async () => {
    const secret = await startApp(user, field(form, "password"), field(form, "code"));
    const org = (await orgSettings()).name;
    const uri = otpauthUri(secret, user.email, org === "Carmia" ? "Carmia" : `Carmia (${org})`);
    return { qr: await QRCode.toDataURL(uri, { margin: 2, width: 400, errorCorrectionLevel: "M" }), key: grouped(secret), uri };
  });
}

export async function confirmAppAction(form: FormData): Promise<{ recovery: string[] | null } | Fail> {
  const user = await requireUser();
  return attempt(() => confirmApp(user, field(form, "code")));
}

export async function newRecoveryCodesAction(form: FormData): Promise<{ recovery: string[] } | Fail> {
  const user = await requireUser();
  return attempt(async () => ({ recovery: await newRecoveryCodes(user, field(form, "password"), field(form, "code")) }));
}

export async function turnOffAction(form: FormData): Promise<{ ok: true } | Fail> {
  const user = await requireUser();
  const r = await attempt(async () => (await turnOff(user, field(form, "password"), field(form, "code")), { ok: true as const }));
  revalidatePath("/settings/account");
  return r;
}
