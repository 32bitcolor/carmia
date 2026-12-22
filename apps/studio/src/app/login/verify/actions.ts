"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/app/actions";
import { finishSignIn } from "@/lib/sign-in";
import { passChallenge } from "@/lib/two-factor";

export async function verifyAction(_: FormState, form: FormData): Promise<FormState> {
  const r = await passChallenge(String(form.get("code") ?? "").slice(0, 100));
  if ("error" in r) {
    if (r.restart) redirect("/login?expired=1");
    return { error: r.error };
  }
  return finishSignIn(r.user, r.next, r.via);
}
