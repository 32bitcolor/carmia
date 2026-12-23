"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { setBrandEditors, type BrandEditors } from "@/lib/brand-kits";
import { deleteFamily, renameFamily, setFamilyFallback } from "@/lib/font-library";
import { errorText } from "@/lib/error-text";

type Result = { ok: true } | { ok: false; error: string };
const run = async (fn: () => Promise<unknown>): Promise<Result> => {
  try {
    await fn();
    revalidatePath("/brand/fonts");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: errorText(e) };
  }
};

export async function renameFamilyAction(id: string, name: string): Promise<Result> {
  const user = await requireUser();
  return run(() => renameFamily(user, id, name));
}

export async function setFamilyFallbackAction(id: string, fallback: string): Promise<Result> {
  const user = await requireUser();
  return run(() => setFamilyFallback(user, id, fallback));
}

export async function deleteFamilyAction(id: string, face?: { weight: string; style: string }): Promise<Result> {
  const user = await requireUser();
  return run(() => deleteFamily(user, id, face));
}

export async function setBrandEditorsAction(who: BrandEditors): Promise<Result> {
  const user = await requireUser();
  const r = await run(() => setBrandEditors(user, who));
  revalidatePath("/brand");
  return r;
}
