import "server-only";
import { randomBytes } from "node:crypto";
import type { CourseInput } from "@carmia/schema";
import sample from "../../../../examples/showcase/meetings-that-matter.json";
import { hashPassword, type SessionUser } from "./auth";
import { createCourse } from "./courses";
import { prisma } from "./db";
import { accountByEmail, addMembership, memberOf } from "./members";
import { emailConfigured, sendEmail } from "./notify";
import { orgSettings } from "./org";
import { issueSetupLink } from "./password-reset";
import { PUBLIC_URL } from "./public-url";
import type { Role } from "./access-rules";

/**
 * First-run setup (/welcome): what an owner sees after creating the first account, and the steps it takes:
 * the organization and its brand, email, the team, then an AI assistant and the sample course.
 */
export interface WelcomeState {
  org: { name: string; logoSrc: string | null; timezone: string };
  brandKit: { id: string; name: string } | null;
  email: { ok: boolean; from?: string };
  members: number;
  sample: { id: string; title: string } | null;
  publicUrl: string;
  completed: boolean;
}

/** The sample course, as shipped in the repo (the demo course on the website). */
export const SAMPLE_TITLE = sample.title;

export async function welcomeState(): Promise<WelcomeState> {
  const s = await orgSettings();
  const [kit, members, course] = await Promise.all([
    prisma.brandKit.findFirst({ where: { isDefault: true }, select: { id: true, name: true } }),
    prisma.membership.count({ where: { disabledAt: null } }),
    prisma.course.findFirst({ where: { title: SAMPLE_TITLE, deletedAt: null }, select: { id: true, title: true }, orderBy: { createdAt: "desc" } }),
  ]);
  return {
    org: { name: s.name, logoSrc: s.logoSrc, timezone: s.timezone },
    brandKit: kit,
    email: emailConfigured(),
    members,
    sample: course,
    publicUrl: PUBLIC_URL,
    completed: !!s.setupCompletedAt,
  };
}

export type Invitee = { name: string; email: string; role: Role };
export type Invited = { name: string; email: string; link?: string; emailed: boolean; joined?: boolean; error?: string };

/**
 * Add people to the organization. New accounts get a one-time link (7 days) to choose their own password, emailed
 * when email is set up and always returned so the owner can pass it on. People with an account join with it.
 */
export async function inviteTeam(me: SessionUser, people: Invitee[], orgName: string): Promise<Invited[]> {
  const mail = emailConfigured().ok;
  const out: Invited[] = [];
  for (const p of people) {
    const email = p.email.trim().toLowerCase();
    const name = p.name.trim() || email.split("@")[0]!;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      out.push({ name, email, emailed: false, error: "That isn't an email address." });
      continue;
    }
    const existing = await accountByEmail(email);
    if (existing) {
      if (await memberOf(existing.id)) {
        out.push({ name: existing.name, email, emailed: false, error: "Already a member." });
        continue;
      }
      await addMembership(existing.id, p.role);
      out.push({ name: existing.name, email, emailed: false, joined: true });
      continue;
    }
    // No usable password until they choose one with the link.
    const user = await prisma.user.create({ data: { name, email, passwordHash: await hashPassword(randomBytes(32).toString("base64url")), mustChangePassword: true } });
    await addMembership(user.id, p.role);
    const link = await issueSetupLink(user.id);
    let emailed = false;
    if (mail) {
      try {
        await sendEmail(email, { title: `${me.name} invited you to ${orgName} on Carmia`, body: "Choose a password to get started. This link works for 7 days.", href: link }, orgName, { action: "Choose a password", footer: `You're receiving this because ${me.name} added you to ${orgName}.` });
        emailed = true;
      } catch {
        // Fall back to the link the owner can share.
      }
    }
    out.push({ name, email, link, emailed });
  }
  return out;
}

/** Add the sample course (the website's demo course) to the owner's courses, once. */
export async function addSampleCourse(me: SessionUser): Promise<string> {
  const have = await prisma.course.findFirst({ where: { title: SAMPLE_TITLE, deletedAt: null }, select: { id: true } });
  if (have) return have.id;
  const { id: _id, ...course } = sample as unknown as CourseInput;
  return createCourse(me.id, course);
}
