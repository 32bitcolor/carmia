import { createDocState, readCourse, Y } from "@carmia/collab";
import { BLOCK_CATALOG, Course, starterBlock } from "@carmia/schema";
import { expect, test, type Frame, type Page } from "@playwright/test";
import pg from "pg";

/**
 * Attack every text a course can hold: each block type, a quiz, the glossary and the course's own fields get script in
 * every place the schema lets text in. Opened by an author and as a learner, none of it may run.
 */
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
const id = `inj${Date.now().toString(36)}`;
const ATTACKS = [
  `<img src=x onerror="window.__pwned='img'">`,
  `"><svg onload="window.__pwned='attr'"></svg>`,
  `</script><script>window.__pwned='script'</script>`,
  `</style><img src=x onerror="window.__pwned='style'">`,
  `<a href="javascript:window.__pwned='link'">go</a>`,
  `javascript:window.__pwned='url'`,
  `<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=x onerror=window.__pwned='mxss'&gt;">`,
  `<span data-math="\\href{javascript:window.__pwned='math'}{x}\\htmlData{a=b}{y}">x</span>`,
];
let tried = 0;

/** Put an attack in every string the course still accepts it in (it's checked one field at a time). */
function poison(input: unknown, offset: number): Course {
  let course = Course.parse(input) as unknown as Record<string, unknown>;
  const paths: (string | number)[][] = [];
  const walk = (v: unknown, path: (string | number)[]) => {
    if (typeof v === "string") paths.push(path);
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i]));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (k !== "id" && k !== "type") walk(x, [...path, k]);
  };
  walk(course, []);
  for (const [n, path] of paths.entries())
    for (let k = 0; k < ATTACKS.length; k++) {
      const next = structuredClone(course);
      let at = next as Record<string | number, unknown>;
      for (const p of path.slice(0, -1)) at = at[p] as Record<string | number, unknown>;
      at[path.at(-1)!] = ATTACKS[(n + offset + k) % ATTACKS.length]!;
      const r = Course.safeParse(next);
      if (!r.success) continue;
      course = r.data as unknown as Record<string, unknown>;
      tried++;
      break;
    }
  return course as unknown as Course;
}

test.beforeAll(async () => {
  await db.connect();
  const me = (await db.query(`SELECT u.id, m."orgId" org FROM "User" u JOIN "Membership" m ON m."userId"=u.id WHERE u.email='owner@courseforge.local'`)).rows[0];
  const types = Object.keys(BLOCK_CATALOG) as (keyof typeof BLOCK_CATALOG)[];
  for (let run = 0; run < 3; run++) {
    const course = poison(
      {
        id: `${id}${run}`,
        title: "Attacks",
        description: "<p>About</p>",
        author: { name: "Author" },
        glossary: [{ id: "g", term: "Term", definition: "<p>Meaning</p>" }],
        footnotes: [{ id: "f", text: "<p>Note</p>" }],
        lessons: [
          { id: "l1", title: "Blocks", description: "<p>Lead</p>", blocks: types.map((t, i) => ({ id: `b${i}`, ...starterBlock(t) })) },
          { id: "l2", title: "Quiz", type: "quiz", quiz: { questions: [{ id: "q", kind: "single", question: "<p>Q</p>", choices: [{ id: "1", text: "<p>a</p>", correct: true }, { id: "2", text: "<p>b</p>" }], feedback: { correct: "<p>Yes</p>", incorrect: "<p>No</p>" } }] } },
        ],
      },
      run * 3,
    );
    const state = createDocState(course as never);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    readCourse(doc); // it's a course Carmia opens
    await db.query(`INSERT INTO "Course"(id,title,"ownerId","orgId","yjsState",visibility,"updatedAt") VALUES($1,$2,$3,$4,$5,'ORG',now())`, [`${id}${run}`, course.title, me.id, me.org, Buffer.from(state)]);
  }
});
test.afterAll(async () => {
  await db.query(`DELETE FROM "Course" WHERE id LIKE $1`, [`${id}%`]);
  await db.end();
});

/** Touch everything: scroll through, open what opens, follow what could be a script link. */
async function use(page: Page, where: string, inside: Page | Frame = page) {
  for (let i = 0; i < 25; i++) {
    await inside.evaluate(() => (document.querySelector('main[aria-label="Lesson canvas"]') ?? document.scrollingElement)?.scrollBy(0, 1400));
    await page.waitForTimeout(60);
  }
  await inside.evaluate(() => {
    for (const d of document.querySelectorAll("details")) d.open = true;
    for (const b of document.querySelectorAll<HTMLElement>(".cf-app button, .cf-theme button, [role=tab]")) b.click();
    for (const a of document.querySelectorAll<HTMLAnchorElement>("a[href]")) if (/^\s*(javascript|data|vbscript):/i.test(a.getAttribute("href")!)) throw new Error(`script link: ${a.outerHTML.slice(0, 200)}`);
  });
  await page.waitForTimeout(400);
  // Safari's engine never answers for a code block's own frame while it's off screen. Any other page has to answer.
  const ran = await Promise.all(
    page.frames().map((f) =>
      Promise.race([
        f.evaluate(() => (window as unknown as { __pwned?: string }).__pwned ?? null).catch(() => null),
        ...(/^(about:srcdoc)?$/.test(f.url()) ? [new Promise<null>((r) => setTimeout(() => r(null), 5000))] : []),
      ]),
    ),
  );
  // A custom code block's own sandboxed frame may run its author's script: that's what it's for. Nothing else may.
  const own = await inside.evaluate(() => (window as unknown as { __pwned?: string }).__pwned ?? null);
  expect(own, `${where}: script ran in Carmia's own page`).toBeNull();
  for (const [i, f] of page.frames().entries()) if (ran[i]) expect(f.parentFrame() && f.url(), `${where}: script ran in ${f.url()}`).toMatch(/about:srcdoc/);
}

test("no text in a course runs as script, for authors or learners", async ({ page }) => {
  test.setTimeout(240_000);
  console.log(`${tried} attacks planted`);
  expect(tried).toBeGreaterThan(300);
  await page.goto("/login");
  await page.fill("#email", "owner@courseforge.local");
  await page.fill("#password", "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  for (let run = 0; run < 3; run++) {
    await page.goto(`/courses/${id}${run}`);
    await page.waitForSelector("[data-cf-block]");
    await use(page, `editor ${run}`);
    // What learners get: the preview, share links and LMS packages are the same player.
    await page.goto(`/courses/${id}${run}`);
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    const el = await page.waitForSelector('iframe[title="Learner preview"]');
    const player = (await el.contentFrame())!;
    await player.waitForSelector("h1");
    await use(page, `cover ${run}`, player);
    for (const lesson of ["l1", "l2"]) {
      // use() pressed every button at once: one of those may still move the course after this does, so ask again.
      await expect(async () => {
        await player.evaluate((l) => (location.hash = `#/lesson/${l}`), lesson);
        await player.waitForSelector(lesson === "l1" ? "[data-cf-block]" : "main", { timeout: 3000 });
      }).toPass({ timeout: 30_000 });
      await use(page, `${lesson} as a learner ${run}`, player);
    }
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await use(page, "course list");
  }
});
