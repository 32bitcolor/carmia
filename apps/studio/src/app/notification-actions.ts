"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fail, type Result } from "@/lib/action-result";


export async function markNotificationsReadAction(ids?: string[]): Promise<Result> {
  try {
    const user = await requireUser();
    await prisma.notification.updateMany({ where: { userId: user.id, readAt: null, ...(ids && { id: { in: ids } }) }, data: { readAt: new Date() } });
    revalidatePath("/notifications");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
