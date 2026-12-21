import "server-only";
import type { Course } from "@carmia/schema";
import { zipSync, type Zippable } from "fflate";
import { webFiles } from "./export";
import type { LanguageEdition } from "./multilang";
import { PUBLIC_URL } from "./public-url";

export type LmsStandard = "scorm12" | "scorm2004" | "xapi" | "cmi5";
export const LMS_STANDARDS: Record<LmsStandard, string> = { scorm12: "SCORM 1.2", scorm2004: "SCORM 2004", xapi: "xAPI (Tin Can)", cmi5: "cmi5" };

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const plain = (html = "") => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
/** A stable IRI for the course (xAPI / cmi5 activity id). */
export const activityIri = (course: Course) => `${PUBLIC_URL}/xapi/courses/${encodeURIComponent(course.id)}`;

/** The quiz that decides the result, if the course is tracked by a quiz. */
function decidingQuiz(course: Course) {
  if (course.tracking.completeBy !== "quiz") return undefined;
  const id = course.tracking.quizLessonId;
  return (id ? course.lessons.find((l) => l.id === id) : undefined) ?? [...course.lessons].reverse().find((l) => l.type === "quiz" && l.quiz);
}

function fileList(files: Zippable) {
  return Object.keys(files)
    .filter((f) => f !== "imsmanifest.xml")
    .map((f) => `      <file href="${xml(f)}"/>`)
    .join("\n");
}

function scorm12Manifest(course: Course, files: Zippable) {
  const t = xml(course.title);
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="courseforge-${xml(course.id)}" version="1.0"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd http://www.imsglobal.org/xsd/imsmd_rootv1p2p1 imsmd_rootv1p2p1.xsd http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="org">
    <organization identifier="org">
      <title>${t}</title>
      <item identifier="item" identifierref="sco" isvisible="true">
        <title>${t}</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="sco" type="webcontent" adlcp:scormtype="sco" href="index.html">
${fileList(files)}
    </resource>
  </resources>
</manifest>
`;
}

/** What each SCORM 2004 edition's manifest declares (same namespaces; the runtime API is API_1484_11 in all three). */
const SCORM_2004_SCHEMAVERSION = { "2nd": "CAM 1.3", "3rd": "2004 3rd Edition", "4th": "2004 4th Edition" } as const;

function scorm2004Manifest(course: Course, files: Zippable) {
  const t = xml(course.title);
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="courseforge-${xml(course.id)}" version="1"
  xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3"
  xmlns:adlseq="http://www.adlnet.org/xsd/adlseq_v1p3"
  xmlns:adlnav="http://www.adlnet.org/xsd/adlnav_v1p3"
  xmlns:imsss="http://www.imsglobal.org/xsd/imsss"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsglobal.org/xsd/imscp_v1p1 imscp_v1p1.xsd http://www.adlnet.org/xsd/adlcp_v1p3 adlcp_v1p3.xsd http://www.adlnet.org/xsd/adlseq_v1p3 adlseq_v1p3.xsd http://www.adlnet.org/xsd/adlnav_v1p3 adlnav_v1p3.xsd http://www.imsglobal.org/xsd/imsss imsss_v1p0.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>${SCORM_2004_SCHEMAVERSION[course.tracking.scormEdition ?? "4th"]}</schemaversion>
  </metadata>
  <organizations default="org">
    <organization identifier="org">
      <title>${t}</title>
      <item identifier="item" identifierref="sco" isvisible="true">
        <title>${t}</title>
        <imsss:sequencing>
          <imsss:deliveryControls completionSetByContent="true" objectiveSetByContent="true"/>
        </imsss:sequencing>
      </item>
      <imsss:sequencing>
        <imsss:controlMode choice="true" flow="true"/>
      </imsss:sequencing>
    </organization>
  </organizations>
  <resources>
    <resource identifier="sco" type="webcontent" adlcp:scormType="sco" href="index.html">
${fileList(files)}
    </resource>
  </resources>
</manifest>
`;
}

/** The original's language tag (the course's own locale; translations carry theirs). */
const lang = (course: Course) => xml(course.locale || "en");

function tincanXml(course: Course, languages: LanguageEdition[] = []) {
  return `<?xml version="1.0" encoding="utf-8" ?>
<tincan xmlns="http://projecttincan.com/tincan.xsd">
  <activities>
    <activity id="${xml(activityIri(course))}" type="http://adlnet.gov/expapi/activities/course">
      <name lang="${lang(course)}">${xml(course.title)}</name>${languages.map((l) => `\n      <name lang="${xml(l.locale)}">${xml(l.course.title)}</name>`).join("")}
      <description lang="${lang(course)}">${xml(plain(course.description) || course.title)}</description>${languages.map((l) => `\n      <description lang="${xml(l.locale)}">${xml(plain(l.course.description) || l.course.title)}</description>`).join("")}
      <launch lang="${lang(course)}">index.html</launch>
    </activity>
  </activities>
</tincan>
`;
}

/** Multi-language packages: the title and description in each extra language, as more langstrings. */
const moreLangs = (languages: LanguageEdition[], pick: (c: Course) => string) => languages.map((l) => `<langstring lang="${xml(l.locale)}">${xml(pick(l.course))}</langstring>`).join("");

function cmi5Xml(course: Course, languages: LanguageEdition[] = []) {
  const quiz = decidingQuiz(course);
  const moveOn = quiz ? "Passed" : "Completed";
  const describe = (c: Course) => plain(c.description) || c.title;
  const desc = `<langstring lang="${lang(course)}">${xml(describe(course))}</langstring>${moreLangs(languages, describe)}`;
  const t = `<langstring lang="${lang(course)}">${xml(course.title)}</langstring>${moreLangs(languages, (c) => c.title)}`;
  return `<?xml version="1.0" encoding="utf-8"?>
<courseStructure xmlns="https://w3id.org/xapi/profiles/cmi5/v1/CourseStructure.xsd">
  <course id="${xml(activityIri(course))}">
    <title>${t}</title>
    <description>${desc}</description>
  </course>
  <au id="${xml(activityIri(course))}/au" moveOn="${moveOn}"${quiz?.quiz ? ` masteryScore="${(quiz.quiz.passingScore / 100).toFixed(2)}"` : ""} launchMethod="AnyWindow">
    <title>${t}</title>
    <description>${desc}</description>
    <url>index.html</url>
  </au>
</courseStructure>
`;
}

/** An LMS package: the web export plus the standard's manifest and the player's launch config. */
export async function buildLmsPackage(course: Course, standard: LmsStandard, languages: LanguageEdition[] = []): Promise<{ zip: Uint8Array; missing: string[] }> {
  // Stamp the package so a newer upload can tell progress saved against an older one ("reset progress after updates").
  course = { ...course, tracking: { ...course.tracking, packageVersion: Math.floor(Date.now() / 1000) } };
  const config = JSON.stringify({ standard, activityId: activityIri(course) }).replace(/</g, "\\u003c");
  // Every language reports as this one course (one activity id, one result), whichever the learner picks.
  const stamped = languages.map((l) => ({ ...l, course: { ...l.course, tracking: course.tracking } }));
  const { files, missing } = await webFiles(course, `  <script id="cf-lms" type="application/json">${config}</script>\n`, stamped);
  delete files["README.txt"];
  const m = buildManifest(course, standard, files, stamped);
  files[m.name] = [new TextEncoder().encode(m.xml), { level: 6 }];
  return { zip: zipSync(files), missing };
}

/** The standard's manifest for a package holding `files` (full packages and live packages). */
export function buildManifest(course: Course, standard: LmsStandard, files: Zippable, languages: LanguageEdition[] = []): { name: string; xml: string } {
  if (standard === "scorm12") return { name: "imsmanifest.xml", xml: scorm12Manifest(course, files) };
  if (standard === "scorm2004") return { name: "imsmanifest.xml", xml: scorm2004Manifest(course, files) };
  if (standard === "xapi") return { name: "tincan.xml", xml: tincanXml(course, languages) };
  return { name: "cmi5.xml", xml: cmi5Xml(course, languages) };
}
