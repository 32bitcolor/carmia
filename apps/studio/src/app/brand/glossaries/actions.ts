"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { deleteGlossary, listGlossaries, saveGlossary, type GlossaryInput, type GlossaryRow } from "@/lib/translation-glossaries";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message.split("\n")[0]! : "Something went wrong." });

export async function glossariesAction(): Promise<Result<GlossaryRow[]>> {
  await requireUser();
  try {
    return { ok: true, data: await listGlossaries() };
  } catch (e) {
    return fail(e);
  }
}

export async function saveGlossaryAction(id: string | null, input: Pick<GlossaryInput, "name" | "sourceLocale" | "entries">): Promise<Result<GlossaryRow>> {
  const user = await requireUser();
  try {
    const data = await saveGlossary(user, id, input);
    revalidatePath("/brand/glossaries");
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteGlossaryAction(id: string): Promise<Result> {
  const user = await requireUser();
  try {
    await deleteGlossary(user, id);
    revalidatePath("/brand/glossaries");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
