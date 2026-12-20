"use server";

import { revalidatePath } from "next/cache";
import { requireOperator } from "@/lib/auth";
import { approveRequest, operatorCreateOrg, reactivateOrg, rejectRequest, suspendOrg } from "@/lib/orgs";

type Result = { ok: true; message?: string } | { ok: false; error: string };
const run = async (fn: () => Promise<string | void>): Promise<Result> => {
  try {
    const message = await fn();
    revalidatePath("/admin/orgs");
    return { ok: true, ...(message && { message }) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
  }
};

export async function approveRequestAction(id: string) {
  const user = await requireOperator();
  return run(async () => {
    const org = await approveRequest(user, id);
    return `${org.name} is ready. Its owner has been emailed.`;
  });
}
export async function rejectRequestAction(id: string, reason: string) {
  const user = await requireOperator();
  return run(() => rejectRequest(user, id, reason));
}
export async function suspendOrgAction(id: string, reason: string) {
  const user = await requireOperator();
  return run(() => suspendOrg(user, id, reason));
}
export async function reactivateOrgAction(id: string) {
  const user = await requireOperator();
  return run(() => reactivateOrg(user, id));
}

export type CreateOrgState = { error?: string; created?: { name: string; email: string; password: string | null; existing: boolean } } | undefined;

export async function createOrgAction(_: CreateOrgState, form: FormData): Promise<CreateOrgState> {
  const user = await requireOperator();
  const get = (k: string) => String(form.get(k) ?? "");
  try {
    const r = await operatorCreateOrg(user, { name: get("orgName"), slug: get("slug"), ownerName: get("ownerName"), ownerEmail: get("ownerEmail") });
    revalidatePath("/admin/orgs");
    return { created: { name: r.org.name, email: get("ownerEmail").trim().toLowerCase(), password: r.temporaryPassword, existing: r.existingAccount } };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Something went wrong." };
  }
}
