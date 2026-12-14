"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth";
import { approveTenant, rejectTenant, removeTenant, retryTenant } from "@/lib/tenants";

type Result = { ok: true } | { ok: false; error: string };
const run = async (fn: () => Promise<unknown>): Promise<Result> => {
  try {
    await fn();
    revalidatePath("/admin/tenants");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
  }
};

export async function approveTenantAction(id: string) {
  const user = await requireOwner();
  return run(() => approveTenant(user, id));
}
export async function rejectTenantAction(id: string, reason: string) {
  const user = await requireOwner();
  return run(() => rejectTenant(user, id, reason));
}
export async function retryTenantAction(id: string) {
  const user = await requireOwner();
  return run(() => retryTenant(user, id));
}
export async function removeTenantAction(id: string, confirm: string) {
  const user = await requireOwner();
  return run(() => removeTenant(user, id, confirm));
}
