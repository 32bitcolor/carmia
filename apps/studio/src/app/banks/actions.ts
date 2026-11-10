"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createLibraryBank, deleteLibraryBank, getLibraryBank, listLibraryBanks, updateLibraryBank, type LibraryBankView } from "@/lib/library-banks";

export type BankResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

/** The library, for a course's "add from library" list and its update badges. */
export async function listLibraryBanksAction(): Promise<BankResult<{ banks: LibraryBankView[] }>> {
  try {
    await requireUser();
    return { ok: true, banks: await listLibraryBanks() };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

export async function getLibraryBankAction(id: string): Promise<BankResult<{ title: string; version: number; questions: unknown[] }>> {
  try {
    await requireUser();
    const b = await getLibraryBank(id);
    if (!b) return { ok: false, error: "That bank is no longer in the library." };
    return { ok: true, title: b.title, version: b.version, questions: b.items };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

/** Copy a course's bank into the library; the course's bank then links to it. */
export async function saveBankToLibraryAction(input: { title: string; description?: string; questions: unknown[] }): Promise<BankResult<{ id: string; version: number }>> {
  try {
    const user = await requireUser();
    const r = await createLibraryBank(user, input);
    revalidatePath("/banks");
    return { ok: true, id: r.id, version: r.version };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

export async function createBlankLibraryBankAction(form: FormData) {
  const user = await requireUser();
  const title = String(form.get("title") ?? "").trim() || "New question bank";
  const r = await createLibraryBank(user, { title });
  redirect(`/banks/${r.id}`);
}

export async function saveLibraryBankAction(id: string, patch: { title?: string; description?: string; questions?: unknown[] }, baseVersion: number): Promise<BankResult<{ version: number }>> {
  try {
    const user = await requireUser();
    const r = await updateLibraryBank(user, id, patch, baseVersion);
    revalidatePath("/banks");
    return { ok: true, version: r.version };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

export async function deleteLibraryBankAction(id: string): Promise<BankResult> {
  try {
    const user = await requireUser();
    await deleteLibraryBank(user, id);
  } catch (e) {
    return { ok: false, error: message(e) };
  }
  revalidatePath("/banks");
  redirect("/banks");
}
