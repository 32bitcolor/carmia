"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** Owners, or whoever made it, can delete a collection (its captures and versions go with it). */
export async function deleteCollectionAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id") ?? "");
  const col = await prisma.webCaptureCollection.findUnique({ where: { id }, select: { createdById: true } });
  if (col && (user.role === "OWNER" || col.createdById === user.id)) await prisma.webCaptureCollection.delete({ where: { id } });
  redirect("/captures");
}

export async function deleteCaptureAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id") ?? "");
  const cap = await prisma.webCapture.findUnique({ where: { id }, select: { collectionId: true, createdById: true } });
  if (!cap) redirect("/captures");
  if (user.role === "OWNER" || cap.createdById === user.id) await prisma.webCapture.delete({ where: { id } });
  redirect(`/captures/${cap.collectionId}`);
}

export async function renameCollectionAction(form: FormData) {
  const user = await requireUser();
  if (user.role === "VIEWER") return;
  const id = String(form.get("id") ?? "");
  const name = String(form.get("name") ?? "").trim().slice(0, 200);
  if (name) await prisma.webCaptureCollection.update({ where: { id }, data: { name } });
  redirect(`/captures/${id}`);
}
