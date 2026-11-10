import { z } from "zod";
import { storyboardToCourse } from "@courseforge/import";
import { audit } from "@/lib/audit";
import { defaultKit, kitStart } from "@/lib/brand-kits";
import { createCourse } from "@/lib/courses";
import { prisma } from "@/lib/db";
import { summarize, suiteAuth, unauthorized, userForSub } from "@/lib/suite-api";

// Tavoro storyboard → first-draft course (Tavoro docs/SUITE.md, step 3). On-screen text
// becomes blocks; narration, visual / interaction / developer notes and assessment items
// become open review comments from "Storyboard", one per note, on the lesson they belong to.
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const md = z.string().max(50_000).nullish();
const Body = z.object({
  sub: z.string().min(1),
  storyboard: z.object({
    title: z.string().min(1).max(200),
    description: md,
    objectives: z.array(z.string().max(500)).max(100).optional(),
    screens: z
      .array(
        z.object({
          id: z.string().max(64),
          title: z.string().max(200),
          type: z.string().max(40),
          onScreenText: md,
          narration: md,
          visualNotes: md,
          interactionNotes: md,
          developerNotes: md,
          objectives: z.array(z.string().max(500)).max(50).optional(),
        }),
      )
      .max(300),
    assessmentItems: z.array(z.object({ prompt: z.string().max(5000), type: z.string().max(40), objectives: z.array(z.string().max(500)).max(50).optional() })).max(200).optional(),
    source: z.object({ url: z.string().max(500).optional(), project: z.string().max(200).optional() }).optional(),
  }),
});

export async function POST(req: Request) {
  if (!(await suiteAuth(req))) return unauthorized();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_request", message: parsed.error.issues[0]?.message ?? "Bad storyboard." }, 400);
  const { sub, storyboard } = parsed.data;
  const user = await userForSub(sub);
  if (!user) return json({ error: "no_account", message: "Sign in to CourseForge with Tavoro once, then try again." }, 404);
  if (user.role === "VIEWER") return json({ error: "forbidden", message: "Viewers in CourseForge can't create courses." }, 403);

  const { course, notes } = storyboardToCourse(storyboard);
  const kit = await defaultKit();
  if (kit) {
    const start = kitStart(kit);
    course.theme = start.theme;
    if (start.logo) course.cover = { ...course.cover, logo: start.logo } as typeof course.cover;
  }
  let id: string;
  try {
    id = await createCourse(user.id, course);
  } catch (e) {
    return json({ error: "invalid_course", message: `Couldn't build a course from that storyboard: ${e instanceof Error ? e.message.slice(0, 300) : "unknown error"}` }, 422);
  }
  if (notes.length) {
    await prisma.comment.createMany({
      data: notes.map((n) => ({ courseId: id, lessonId: n.lessonId, blockId: n.blockId ?? null, authorName: "Storyboard", context: n.label, body: n.body.slice(0, 10_000) })),
    });
  }
  await audit(user, "course.created", { type: "course", id, label: course.title }, { via: "tavoro-storyboard", screens: storyboard.screens.length, notes: notes.length });
  const [summary] = await summarize([id]);
  return json({ course: summary, notes: notes.length }, 201);
}
