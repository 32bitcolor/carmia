"use server";

import type { Format, FormatPresets } from "@courseforge/schema";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { saveFormatPreset, setPresetEditors, type PresetEditors } from "@/lib/format-presets";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message.split("\n")[0]! : "Something went wrong." });

export async function saveFormatPresetAction(format: Format, preset: unknown): Promise<Result<FormatPresets>> {
  const user = await requireUser();
  try {
    const data = await saveFormatPreset(user, format, preset);
    revalidatePath("/brand/presets");
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}

export async function setPresetEditorsAction(who: PresetEditors): Promise<Result> {
  const user = await requireUser();
  try {
    await setPresetEditors(user, who);
    revalidatePath("/brand/presets");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
