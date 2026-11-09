import { audit } from "@/lib/audit";
import { atLeast, courseAccess } from "@/lib/access";
import { defaultKit, kitStart } from "@/lib/brand-kits";
import { listLibrary } from "@/lib/course-library";
import { createCourse } from "@/lib/courses";
import { summarize, suiteAuth, unauthorized, userForSub } from "@/lib/suite-api";
import { TEMPLATES } from "@/lib/templates";

// The suite API for Tavoro (lib/suite-api.ts).
//   GET ?ids=a,b         summaries of these courses (for linked cards)
//   GET ?ids=a&sub=…     the same, only those this Tavoro person can edit (linking)
//   GET ?sub=…&q=…       courses this Tavoro person can edit here (the link picker)
//   POST {sub, title}    a new blank course owned by that person
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function GET(req: Request) {
  if (!(await suiteAuth(req))) return unauthorized();
  const sp = new URL(req.url).searchParams;
  const ids = (sp.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const sub = sp.get("sub");
  if (ids.length && !sub) return json({ courses: await summarize(ids) });
  const user = await userForSub(sub);
  if (!user) return json({ error: "no_account", message: "Sign in to CourseForge with Tavoro once, then try again." }, 404);
  if (ids.length) {
    // These courses, only where this person can edit them (linking checks this).
    const ok: string[] = [];
    for (const id of ids.slice(0, 50)) if (atLeast(await courseAccess(user, id), "edit")) ok.push(id);
    return json({ courses: (await summarize(ok)).filter((c) => !c.deleted) });
  }
  const lib = await listLibrary(user, { q: sp.get("q") ?? "", view: "all", sort: "updated" });
  const editable = lib.courses.filter((c) => atLeast(c.level, "edit") && !c.deletedAt).slice(0, 50);
  return json({ courses: await summarize(editable.map((c) => c.id)).then((s) => editable.map((c) => s.find((x) => x.id === c.id)!).filter(Boolean)) });
}

export async function POST(req: Request) {
  if (!(await suiteAuth(req))) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { sub?: string; title?: string };
  const user = await userForSub(body.sub ?? null);
  if (!user) return json({ error: "no_account", message: "Sign in to CourseForge with Tavoro once, then try again." }, 404);
  if (user.role === "VIEWER") return json({ error: "forbidden", message: "Viewers in CourseForge can't create courses." }, 403);
  const title = String(body.title ?? "").trim().slice(0, 200) || "Untitled course";
  const input = TEMPLATES.blank.build(title);
  const kit = await defaultKit();
  if (kit) {
    const start = kitStart(kit);
    input.theme = start.theme;
    if (start.logo) input.cover = { ...input.cover, logo: start.logo } as typeof input.cover;
  }
  const id = await createCourse(user.id, input);
  await audit(user, "course.created", { type: "course", id, label: title }, { via: "tavoro" });
  const [summary] = await summarize([id]);
  return json({ course: summary }, 201);
}
