"use server";

import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { redirect } from "next/navigation";
import type { FormState } from "@/app/actions";
import { finishSignIn } from "@/lib/sign-in";
import { challengePasskey, passChallenge, type Proof } from "@/lib/two-factor";

async function verify(proof: Proof): Promise<FormState> {
  const r = await passChallenge(proof);
  if ("error" in r) {
    if (r.restart) redirect("/login?expired=1");
    return { error: r.error };
  }
  return finishSignIn(r.user, r.next, r.via);
}

export async function verifyAction(_: FormState, form: FormData): Promise<FormState> {
  return verify({ code: String(form.get("code") ?? "").slice(0, 100) });
}

/** What to ask the browser for; null when this sign-in has run out of time. */
export async function askPasskeyAction() {
  return challengePasskey();
}

export async function verifyPasskeyAction(answer: AuthenticationResponseJSON): Promise<FormState> {
  return verify({ passkey: answer });
}
