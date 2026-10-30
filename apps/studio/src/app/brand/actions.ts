"use server";

import { BrandKit, type BrandFont } from "@courseforge/brand";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { confirmSiteFont, createKit, deleteKit, fontFromGoogle, saveKit, setDefaultKit } from "@/lib/brand-kits";

export type KitResult = { ok: true; version: number } | { ok: false; error: string };
const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

export async function saveKitAction(id: string, kit: unknown, version: number): Promise<KitResult> {
  const user = await requireUser();
  try {
    const row = await saveKit(user, id, kit, version);
    revalidatePath("/brand");
    return { ok: true, version: row.version };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

export async function createBlankKitAction(form: FormData) {
  const user = await requireUser();
  const name = String(form.get("name") ?? "").trim() || "New brand";
  const row = await createKit(user, BrandKit.parse({ name, colors: { primary: "#2f5bea" } }));
  redirect(`/brand/${row.id}`);
}

export async function deleteKitAction(id: string): Promise<KitResult> {
  const user = await requireUser();
  try {
    await deleteKit(user, id);
  } catch (e) {
    return { ok: false, error: message(e) };
  }
  redirect("/brand");
}

export async function setDefaultKitAction(id: string | null): Promise<KitResult> {
  const user = await requireUser();
  try {
    await setDefaultKit(user, id);
    revalidatePath("/brand");
    return { ok: true, version: 0 };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

/** Pick a font from Google Fonts / the bundled set; files are self-hosted now, saved with the kit. */
export async function chooseFontAction(family: string, role: "heading" | "body", weight?: number): Promise<{ ok: true; font: BrandFont } | { ok: false; error: string }> {
  const user = await requireUser();
  if (user.role === "VIEWER") return { ok: false, error: "Viewers can't edit brand kits." };
  try {
    return { ok: true, font: await fontFromGoogle(family, role, user.id, weight) };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}

/** Someone confirmed the organisation may embed the website's font: import those files. */
export async function confirmSiteFontAction(font: BrandFont): Promise<{ ok: true; font: BrandFont } | { ok: false; error: string }> {
  const user = await requireUser();
  if (user.role === "VIEWER") return { ok: false, error: "Viewers can't edit brand kits." };
  try {
    return { ok: true, font: await confirmSiteFont(font, user.id) };
  } catch (e) {
    return { ok: false, error: message(e) };
  }
}
