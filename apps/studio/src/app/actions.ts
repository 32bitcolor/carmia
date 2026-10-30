"use server";

import { createDocState } from "@courseforge/collab";
import { redirect } from "next/navigation";
import { endSession, hashPassword, requireUser, startSession, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { TEMPLATES, type TemplateId } from "@/lib/templates";

export type FormState = { error?: string } | undefined;

export async function setupAction(_: FormState, form: FormData): Promise<FormState> {
  // First-run only: the first account becomes the owner.
  if ((await prisma.user.count()) > 0) return { error: "Setup is already complete. Sign in instead." };
  // On a public server, only someone holding SETUP_TOKEN (from the server's .env) can claim ownership.
  const required = process.env.SETUP_TOKEN;
  if (required && form.get("token") !== required) return { error: "This setup link is invalid. Use the link with the setup token." };
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!name || !email.includes("@")) return { error: "Enter your name and a valid email." };
  if (password.length < 10) return { error: "Use a password of at least 10 characters." };
  const user = await prisma.user.create({ data: { name, email, passwordHash: await hashPassword(password), role: "OWNER" } });
  await startSession(user.id);
  redirect("/");
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) return { error: "Email or password is incorrect." };
  await startSession(user.id);
  redirect("/");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}

export async function createCourseAction(form: FormData) {
  const user = await requireUser();
  if (user.role === "VIEWER") throw new Error("Viewers can't create courses");
  const template = (String(form.get("template") ?? "blank") as TemplateId) in TEMPLATES ? (String(form.get("template")) as TemplateId) : "blank";
  const title = String(form.get("title") ?? "").trim() || "Untitled course";
  // Create the row first to get the id, then store the initial document with that id.
  const row = await prisma.course.create({ data: { title, ownerId: user.id, yjsState: new Uint8Array() } });
  const state = createDocState({ ...TEMPLATES[template].build(title), id: row.id });
  await prisma.course.update({ where: { id: row.id }, data: { yjsState: new Uint8Array(state) } });
  redirect(`/courses/${row.id}`);
}

export async function deleteCourseAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id"));
  const course = await prisma.course.findUnique({ where: { id } });
  if (!course) return;
  if (user.role !== "OWNER" && course.ownerId !== user.id) throw new Error("Not allowed");
  await prisma.course.delete({ where: { id } });
  redirect("/");
}
