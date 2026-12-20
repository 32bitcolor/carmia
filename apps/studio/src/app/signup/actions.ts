"use server";

import { redirect } from "next/navigation";
import { clientIp } from "@/lib/audit";
import { requestOrg, slugProblem } from "@/lib/orgs";
import type { FormState } from "../actions";

export async function signupAction(_: FormState, form: FormData): Promise<FormState> {
  const get = (k: string) => String(form.get(k) ?? "");
  let token: string;
  try {
    ({ token } = await requestOrg({ orgName: get("orgName"), name: get("name"), email: get("email"), slug: get("slug"), password: get("password"), confirm: get("confirm"), note: get("note"), website: get("website") }, await clientIp()));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Something went wrong. Try again." };
  }
  redirect(`/signup/status/${token}?new=1`);
}

/** Live check for the sign-in name field. */
export async function checkSlugAction(slug: string): Promise<string | null> {
  return slugProblem(slug.trim().toLowerCase());
}
