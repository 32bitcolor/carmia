"use server";

import { redirect } from "next/navigation";
import { clientIp } from "@/lib/audit";
import { completePasswordReset, requestPasswordReset } from "@/lib/password-reset";
import type { FormState } from "../actions";
import { errorText } from "@/lib/error-text";

export async function forgotAction(_: FormState, form: FormData): Promise<FormState> {
  try {
    await requestPasswordReset(String(form.get("email") ?? ""), await clientIp());
  } catch (e) {
    return { error: errorText(e, "Something went wrong. Try again.") };
  }
  redirect("/forgot?sent=1");
}

export async function resetAction(_: FormState, form: FormData): Promise<FormState> {
  let email: string;
  let kind: string;
  try {
    ({ email, kind } = await completePasswordReset(String(form.get("token") ?? ""), String(form.get("password") ?? ""), String(form.get("confirm") ?? "")));
  } catch (e) {
    return { error: errorText(e, "Something went wrong. Try again.") };
  }
  // A new password lifts any sign-in lockout for that address (the throttle lives in app/actions.ts, on globalThis).
  (globalThis as typeof globalThis & { __cfThrottle?: { succeed(email: string): void } }).__cfThrottle?.succeed(email);
  redirect(kind === "setup" ? "/login?reset=setup" : "/login?reset=1");
}
