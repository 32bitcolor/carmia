import { jwtVerify } from "jose";
import { courseAccess } from "@/lib/access";
import { audit } from "@/lib/audit";
import { currentUser } from "@/lib/auth";
import { readLiveCourse } from "@/lib/live-docs";
import { prisma } from "@/lib/db";
import { renderPdf } from "@/lib/renderer";
import { buildWebExport } from "@/lib/export";
import { buildLmsPackage, LMS_STANDARDS, type LmsStandard } from "@/lib/lms-export";
import { languageEditions, parseLanguages } from "@/lib/multilang";
import { NO_ORG, orgOfCourse } from "@/lib/org-links";
import { withOrg } from "@/lib/org-context";

/**
 * Download the course:
 *   ?format=json (default)  the course document (the format the player and MCP tools use)
 *   ?format=web             a self-contained website (.zip) that opens offline
 *   ?format=scorm12|scorm2004|xapi|cmi5   an LMS package (.zip)
 *   ?format=pdf             the whole course as a printable PDF (&paper=Letter for US letter)
 * Websites and LMS packages take &languages=all or &languages=fr,de: the course's translations go in the
 * same package, and learners choose their language at launch (multi-language publishing).
 */
async function handle(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Either a signed-in user, or a signed 1-hour link minted by the MCP export_course tool.
  const sig = new URL(req.url).searchParams.get("sig");
  const claims = sig ? await jwtVerify(sig, new TextEncoder().encode(process.env.SESSION_SECRET ?? ""), { audience: "export" }).then((r) => r.payload, () => null) : null;
  const signed = claims?.course === id;
  const user = signed ? null : await currentUser();
  if (!signed && !user) return new Response("Unauthorized", { status: 401 });
  // A signed-in person needs view access; a signed link was minted after the same check (MCP export_course).
  if (user && (await courseAccess(user, id)) === "none") return new Response("Not found", { status: 404 });
  const course = await readLiveCourse(id, user ?? undefined);
  if (!course) return new Response("Not found", { status: 404 });
  const slug = course.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "course";
  const format = new URL(req.url).searchParams.get("format");
  const who = await currentUser();
  // Publishing waits for image updates to be reviewed (screen capture refresh runs).
  if (course && format && format !== "json") {
    const { PUBLISH_BLOCKED } = await import("@/lib/image-review");
    if (await prisma.courseImageUpdate.count({ where: { courseId: id, status: "pending" } })) return Response.json({ error: PUBLISH_BLOCKED }, { status: 409 });
  }
  // Multi-language publishing: the chosen translations, each built on this course's structure.
  let languages: Awaited<ReturnType<typeof languageEditions>> = [];
  if (format === "web" || (format && format in LMS_STANDARDS)) {
    try {
      // A signed link carries the languages its tool call checked (the reader there is the course's owner).
      const wanted = signed ? (Array.isArray(claims?.languages) ? (claims.languages as string[]) : undefined) : new URL(req.url).searchParams.get("languages");
      languages = await languageEditions(user ?? undefined, course, parseLanguages(wanted));
    } catch (e) {
      return Response.json({ error: e instanceof Error ? e.message : "Those languages can't be published." }, { status: 400 });
    }
  }
  if (course && format && format !== "json") await audit(who ? { id: who.id, name: who.name } : { id: "", name: "Signed link (AI assistant)" }, "course.exported", { type: "course", id, label: course.title }, { format, ...(languages.length && { languages: languages.map((l) => l.locale) }) });
  if (format && format in LMS_STANDARDS) {
    try {
      const { zip, missing } = await buildLmsPackage(course, format as LmsStandard, languages);
      return new Response(new Uint8Array(zip), {
        headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${slug}${languages.length ? "-multilanguage" : ""}-${format}.zip"`, ...(missing.length ? { "x-courseforge-missing": String(missing.length) } : {}) },
      });
    } catch (e) {
      return Response.json({ error: e instanceof Error ? e.message : "Export failed." }, { status: 500 });
    }
  }
  if (format === "pdf") {
    try {
      const file = await renderPdf(course, new URL(req.url).searchParams.get("paper") === "Letter" ? "Letter" : "A4");
      return new Response(file as BodyInit, { headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${slug}.pdf"` } });
    } catch (e) {
      return Response.json({ error: e instanceof Error ? e.message : "PDF export failed." }, { status: 502 });
    }
  }
  if (format === "web") {
    try {
      const { zip, missing } = await buildWebExport(course, languages);
      return new Response(new Uint8Array(zip), {
        headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${slug}${languages.length ? "-multilanguage" : ""}-website.zip"`, ...(missing.length ? { "x-courseforge-missing": String(missing.length) } : {}) },
      });
    } catch (e) {
      return Response.json({ error: e instanceof Error ? e.message : "Export failed." }, { status: 500 });
    }
  }
  return new Response(JSON.stringify(course, null, 2), {
    headers: { "content-type": "application/json", "content-disposition": `attachment; filename="${slug}.carmia.json"` },
  });
}

/** A signed link (no session) runs in the course's organization; everything else in the session's. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const params = await ctx.params;
  const run = () => handle(req, { params: Promise.resolve(params) });
  if (!new URL(req.url).searchParams.has("sig")) return run();
  const orgId = await orgOfCourse(params.id);
  return withOrg(orgId ?? NO_ORG, run);
}
