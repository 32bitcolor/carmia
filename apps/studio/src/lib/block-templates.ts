import "server-only";
import { Block, starterBlock, starterQuestion, type BlockInput } from "@courseforge/schema";
import { z } from "zod";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { prisma } from "./db";
import { CANVAS_TEMPLATES } from "./canvas-templates";
import { LESSON_TEMPLATES } from "./lesson-templates";
import { instantiate } from "./template-ids";
export { instantiate };

/**
 * Block templates: a reusable run of blocks. Built-in ones ship with
 * CourseForge; saved ones are shared across the organisation. Inserting a
 * template gives every block and item a fresh id (and keeps internal
 * references, like scenario choices pointing at scenes, intact).
 */
export interface TemplateView {
  id: string;
  name: string;
  description: string;
  builtIn: boolean;
  /** Built-in groups: whole lessons, and canvas layouts. */
  group?: "lesson" | "canvas";
  blockTypes: string[];
  createdBy?: string;
  updatedAt?: string;
}

// Each source block needs its own id: instantiate() maps equal ids to the same fresh id.
let seq = 0;
const b = (type: Parameters<typeof starterBlock>[0], patch: Partial<BlockInput> = {}): BlockInput => ({ id: `t${++seq}`, ...starterBlock(type), ...patch }) as BlockInput;

const BUILT_IN: { id: string; name: string; description: string; group?: "lesson" | "canvas"; blocks: () => BlockInput[] }[] = [
  {
    id: "builtin:opener",
    name: "Lesson opener",
    description: "A hero band, then the numbers that say why this matters.",
    blocks: () => [b("hero"), b("stats", { variant: "cards" })],
  },
  {
    id: "builtin:concept-check",
    name: "Concept and check",
    description: "Explain an idea with text and an image, then check understanding.",
    blocks: () => [
      b("text"),
      b("image", { variant: "image-text", content: { image: { src: "/golden/notes.jpg", alt: "Notes on a desk" }, heading: "What it looks like", body: "<p>Show the idea in context.</p>", imageSide: "right" } as never }),
      b("knowledge-check"),
    ],
  },
  {
    id: "builtin:key-ideas",
    name: "Three key ideas",
    description: "Icon cards for the main points, closed with a statement.",
    blocks: () => [b("cards"), b("statement", { variant: "rule" })],
  },
  {
    id: "builtin:compare-reflect",
    name: "Compare and reflect",
    description: "A before/after comparison, then a reflection question.",
    blocks: () => [b("before-after"), b("knowledge-check", { content: { ...starterQuestion("reflection") } as never })],
  },
  {
    id: "builtin:wrap-up",
    name: "Wrap-up",
    description: "The takeaway, a checklist to act on, and where to go next.",
    blocks: () => [
      b("statement", { variant: "band", style: { surface: "brand" } as never }),
      b("list", { variant: "checklist", content: { heading: "Before you go", items: [{ id: "a", text: "<p>One thing to try this week</p>" }, { id: "b", text: "<p>One conversation to have</p>" }, { id: "c", text: "<p>One habit to drop</p>" }] } as never }),
      b("button"),
    ],
  },
  ...LESSON_TEMPLATES,
  ...CANVAS_TEMPLATES.map((t) => ({ ...t, group: "canvas" as const })),
];

const Blocks = z.array(Block).min(1).max(40);
const summary = (blocks: { type: string }[]) => blocks.map((x) => x.type);

export async function listTemplates(): Promise<TemplateView[]> {
  const rows = await prisma.blockTemplate.findMany({ orderBy: { updatedAt: "desc" }, include: { createdBy: { select: { name: true } } } });
  return [
    ...rows.map((r) => ({ id: r.id, name: r.name, description: r.description, builtIn: false, blockTypes: summary(r.blocks as { type: string }[]), createdBy: r.createdBy.name, updatedAt: r.updatedAt.toISOString() })),
    ...BUILT_IN.map((t) => ({ id: t.id, name: t.name, description: t.description, builtIn: true, ...(t.group && { group: t.group }), blockTypes: summary(t.blocks()) })),
  ];
}

/** A template's blocks, ready to insert (fresh ids). */
export async function templateBlocks(id: string): Promise<BlockInput[] | null> {
  return (await templateWithBlocks(id))?.blocks ?? null;
}

/** A template's name and blocks (fresh ids): for making a whole lesson from it. */
export async function templateWithBlocks(id: string): Promise<{ name: string; blocks: BlockInput[] } | null> {
  const builtIn = BUILT_IN.find((t) => t.id === id);
  if (builtIn) return { name: builtIn.name, blocks: instantiate(builtIn.blocks()) };
  const row = await prisma.blockTemplate.findUnique({ where: { id } });
  return row ? { name: row.name, blocks: instantiate(row.blocks as unknown[]) } : null;
}

export async function saveTemplate(user: SessionUser, input: { name: string; description?: string; blocks: unknown[] }) {
  if (user.role === "VIEWER") throw new Error("Viewers can't save templates.");
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error("Give the template a name.");
  const r = Blocks.safeParse(input.blocks);
  if (!r.success) throw new Error(`Those blocks aren't valid: ${r.error.issues[0]?.message ?? "unknown problem"}`);
  // Course-specific links don't travel: lesson jumps, bank draws, glossary and footnote references.
  const portable = JSON.parse(JSON.stringify(r.data).replace(/<a href=\\"#(term|fn):[\w-]+\\">(.*?)<\/a>/g, "$2")) as Block[];
  for (const x of portable) {
    if (x.type === "knowledge-check") delete (x.content as { bankId?: string }).bankId;
    if (x.type === "button") for (const it of x.content.items) if (it.action.kind === "lesson") delete it.action.lessonId;
  }
  const row = await prisma.blockTemplate.create({ data: { name, description: (input.description ?? "").trim().slice(0, 240), blocks: portable as object, createdById: user.id } });
  await audit(user, "template.saved", { type: "template", id: row.id, label: row.name });
  return { id: row.id, name: row.name };
}

export async function deleteTemplate(user: SessionUser, id: string) {
  if (id.startsWith("builtin:")) throw new Error("Built-in templates can't be deleted.");
  const row = await prisma.blockTemplate.findUnique({ where: { id } });
  if (!row) throw new Error("That template doesn't exist.");
  if (user.role !== "OWNER" && row.createdById !== user.id) throw new Error("Only the person who saved a template (or the owner) can delete it.");
  await prisma.blockTemplate.delete({ where: { id } });
  await audit(user, "template.deleted", { type: "template", id, label: row.name });
}
