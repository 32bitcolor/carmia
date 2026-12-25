import { SignJWT } from "jose";
import { z } from "zod";
import { PUBLIC_URL } from "../../public-url";
import { LanguagesArg, OffsetArg, type ToolContext, ok, okList, page } from "../shared";
import { sessionKey } from "../../session-secret";

export function registerDeliveryTools({ user, tool, assertCourse }: ToolContext) {
  /* ----------------------------------------------------------------- ship */

  /** The translations a languages argument names, each one the caller may open (throws a message otherwise). */
  const checkLanguages = async (course_id: string, languages: string[]) => (await import("../../multilang")).checkLanguages(course_id, languages, (id) => assertCourse(id));

  tool(
    "export_course",
    {
      title: "Export course",
      description: "Get a download link (valid 1 hour): an LMS package (scorm12, scorm2004 in the edition set by tracking.scormEdition, xapi, cmi5), a self-contained website (web, opens offline), a printable PDF (pdf) or the course file (json). LMS packages report progress, quiz scores and question-level answers as set by the course's tracking settings (update_course tracking). Websites and LMS packages can hold the course's translations too (languages): one multi-language package.",
      inputSchema: { course_id: z.string(), format: z.enum(["web", "json", "scorm12", "scorm2004", "xapi", "cmi5", "pdf"]).default("web"), languages: LanguagesArg, paper: z.enum(["A4", "Letter"]).default("A4").describe("For pdf") },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, format, languages, paper }: { course_id: string; format: string; languages?: string[]; paper: "A4" | "Letter" }) => {
      await assertCourse(course_id);
      if (format !== "json") await (await import("../../image-review")).assertNoPendingImages(course_id);
      let langs: string[] = [];
      if (languages?.length) {
        if (format !== "web" && !["scorm12", "scorm2004", "xapi", "cmi5"].includes(format)) throw new Error("Only websites (web) and LMS packages hold several languages. Export each translation's PDF or course file from that translation.");
        langs = await checkLanguages(course_id, languages);
      }
      const sig = await new SignJWT({ course: course_id, format, ...(langs.length && { languages: langs }) }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").setAudience("export").sign(sessionKey());
      return ok({ url: `${PUBLIC_URL}/api/courses/${course_id}/export?format=${format}${langs.length ? `&languages=${encodeURIComponent(langs.join(","))}` : ""}${format === "pdf" && paper === "Letter" ? "&paper=Letter" : ""}&sig=${sig}`, expires_in_minutes: 60, ...(langs.length && { languages: langs }) });
    },
  );

  /* ---------------------------------------------------------- translation */

  tool(
    "get_translation_units",
    {
      title: "Get text to translate",
      description:
        "Every piece of learner-facing text in the course as translation units { id, kind: plain|rich, text }, plus the player's own interface text (ids labels.*), with the existing translation into target_language where there is one. Translate each text (rich text: keep the HTML tags and href values exactly, translate only the words; labels: keep {placeholders} and ICU plural syntax {n, plural, one {…} other {…}}, adding the plural categories the language needs) and send them back with apply_translation. A long course comes in parts: apply what you have, then call again with next_offset (or with only_untranslated, which leaves out what's done).",
      inputSchema: {
        course_id: z.string(),
        target_language: z.string().describe("BCP 47 tag: fr, de, es-MX, ar, ja…"),
        only_untranslated: z.boolean().default(false),
        include_labels: z.boolean().default(true),
        offset: OffsetArg,
        limit: z.number().int().min(1).max(5000).optional().describe("At most this many units (default: as many as fit in one answer)"),
        glossary_id: z.string().optional().describe("A translation glossary (list_translation_glossaries) to follow: returns the terms this course uses with their approved translations, and the ones to keep as they are"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, target_language, only_untranslated, include_labels, offset, limit, glossary_id }: { course_id: string; target_language: string; only_untranslated: boolean; include_labels: boolean; offset: number; limit?: number; glossary_id?: string }) => {
      await assertCourse(course_id);
      const { translationUnits } = await import("../../translations");
      const r = await translationUnits(user, course_id, target_language);
      const all = r.units
        .filter((u) => include_labels || !u.id.startsWith("labels."))
        .filter((u) => !only_untranslated || !r.targets.has(u.id))
        .map((u) => ({ id: u.id, kind: u.kind, text: u.text, ...(r.targets.has(u.id) && { translation: r.targets.get(u.id) }) }));
      // As many as an assistant can take in at once: a client cuts off a longer answer without saying so.
      let room = 60_000;
      const from = all.slice(offset, limit ? offset + limit : undefined);
      const fits = from.findIndex((u) => (room -= JSON.stringify(u).length) < 0);
      const units = fits > 0 ? from.slice(0, fits) : fits === 0 ? from.slice(0, 1) : from;
      const next = offset + units.length;
      let glossary: unknown;
      if (glossary_id) {
        const { getGlossary, termsForCourse } = await import("../../translation-glossaries");
        const g = await getGlossary(glossary_id);
        glossary = { id: g.id, name: g.name, terms: termsForCourse(g.entries, r.units, r.trg) };
      }
      return okList(
        { source_language: r.course.locale || "en", target_language: r.trg, existing_translation_id: r.existingId ?? null, count: units.length, total: all.length, ...(next < all.length && { next_offset: next }), units, ...(glossary !== undefined && { glossary }) },
        [next < all.length ? `Units ${offset + 1} to ${next} of ${all.length}: translate and apply these, then call again with offset ${next}.` : "", glossary_id ? "Use each glossary term's translation wherever the term appears; keep do_not_translate terms exactly as written. Terms with translation null have no approved translation yet in this language." : ""].filter(Boolean).join(" ") || undefined,
      );
    },
  );

  tool(
    "apply_translation",
    {
      title: "Apply translation",
      description:
        "Create or update the course's translation into target_language from translated text by unit id (from get_translation_units). The translation is its own course, linked to this one, with the language set (right to left for Arabic, Hebrew…). It's rebuilt from this course's current content, so new blocks come along; units you leave out keep an earlier translation, or else the source text. Send large courses in several calls: each call adds to what's there.",
      inputSchema: { course_id: z.string(), target_language: z.string(), texts: z.record(z.string(), z.string()).describe("{ unit id: translated text }"), glossary_id: z.string().optional().describe("Check the translation against this glossary: glossary.mismatches lists text that doesn't use an approved term") },
    },
    async ({ course_id, target_language, texts, glossary_id }: { course_id: string; target_language: string; texts: Record<string, string>; glossary_id?: string }) => {
      await assertCourse(course_id, "edit");
      const { applyTranslation } = await import("../../translations");
      const r = await applyTranslation(user, course_id, target_language, new Map(Object.entries(texts)), undefined, glossary_id);
      const notes = [
        r.untranslated ? `${r.untranslated} units are still in the source language: call get_translation_units with only_untranslated to finish.` : "Every unit is translated. validate_course on the translation, then render_preview to check it.",
        r.glossary?.mismatches ? `${r.glossary.mismatches} places don't use the glossary's approved terms (glossary.examples): fix them and apply again.` : "",
      ].filter(Boolean);
      return ok({ ...r, editor_url: `${PUBLIC_URL}/courses/${r.courseId}` }, notes.join(" "));
    },
  );

  tool(
    "list_translations",
    { title: "List translations", description: "A course's translations (language, title, id), or for a translation, the course it came from. Ones you can't open are listed by language only (hidden: true).", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const { listTranslations } = await import("../../translations");
      return ok(await listTranslations(user, course_id));
    },
  );

  /* ------------------------------------------------- translation glossaries */

  const glossaryOut = (g: Awaited<ReturnType<typeof import("../../translation-glossaries").getGlossary>>, withEntries = false) => ({
    id: g.id,
    name: g.name,
    source_language: g.sourceLocale,
    languages: g.locales,
    terms: g.entries.length,
    updated_at: g.updatedAt,
    ...(withEntries && { entries: g.entries.map((e) => ({ term: e.term, translations: e.translations, ...(e.dnt && { do_not_translate: true }), ...(e.note && { note: e.note }) })) }),
  });
  const GlossaryEntryArg = z.object({
    term: z.string().describe("The term as written in the source language"),
    translations: z.record(z.string(), z.string()).default({}).describe("{ language tag: approved translation }"),
    do_not_translate: z.boolean().optional().describe("Keep the term as it is in every language (product and brand names)"),
    note: z.string().optional().describe("Context for translators"),
  });
  const toEntries = (list?: z.infer<typeof GlossaryEntryArg>[]) => list?.map((e) => ({ term: e.term, translations: e.translations, dnt: e.do_not_translate, note: e.note }));

  tool(
    "list_translation_glossaries",
    { title: "List translation glossaries", description: "The organization's translation glossaries (Settings → Translation glossaries): approved translations of its terms per language, and terms never to translate. Pass one's id as glossary_id to get_translation_units and apply_translation when translating.", inputSchema: {}, annotations: { readOnlyHint: true } },
    async () => {
      const { listGlossaries } = await import("../../translation-glossaries");
      return ok((await listGlossaries()).map((g) => glossaryOut(g)));
    },
  );

  tool(
    "get_translation_glossary",
    { title: "Get translation glossary", description: "A translation glossary's terms: each term, its approved translations by language, do_not_translate and a note.", inputSchema: { glossary_id: z.string(), limit: z.number().int().min(1).max(5000).default(500), offset: OffsetArg }, annotations: { readOnlyHint: true } },
    async ({ glossary_id, limit, offset }: { glossary_id: string; limit: number; offset: number }) => {
      const { getGlossary } = await import("../../translation-glossaries");
      const g = glossaryOut(await getGlossary(glossary_id), true);
      const p = page(g.entries ?? [], offset, limit);
      return okList({ ...g, entries: p.items, ...(p.next_offset !== undefined && { next_offset: p.next_offset }) }, p.note);
    },
  );

  tool(
    "save_translation_glossary",
    {
      title: "Create or update translation glossary",
      description:
        "Create a translation glossary (no glossary_id) or change one. entries replaces every term; upsert adds or changes terms (matched by term, any case) and keeps the rest; remove deletes terms; csv imports the CSV layout of the glossary page (header: source language tag, then one column per language tag, optional \"do not translate\" and \"note\") and replaces the terms. Editors and owners only.",
      inputSchema: {
        glossary_id: z.string().optional(),
        name: z.string().max(120).optional().describe("Required when creating"),
        source_language: z.string().optional().describe("The language the terms are written in (default en)"),
        entries: z.array(GlossaryEntryArg).max(5000).optional(),
        upsert: z.array(GlossaryEntryArg).max(5000).optional(),
        remove: z.array(z.string()).max(5000).optional(),
        csv: z.string().max(2_000_000).optional(),
      },
      annotations: { destructiveHint: true },
    },
    async (a: { glossary_id?: string; name?: string; source_language?: string; entries?: z.infer<typeof GlossaryEntryArg>[]; upsert?: z.infer<typeof GlossaryEntryArg>[]; remove?: string[]; csv?: string }) => {
      const { saveGlossary } = await import("../../translation-glossaries");
      let entries: unknown = toEntries(a.entries);
      let source = a.source_language;
      if (a.csv) {
        const { glossaryFromCsv } = await import("../../glossary-terms");
        const parsed = glossaryFromCsv(a.csv);
        entries = parsed.entries;
        source ??= parsed.sourceLocale;
      }
      const g = await saveGlossary(user, a.glossary_id ?? null, { name: a.name, sourceLocale: source, entries, upsert: toEntries(a.upsert), remove: a.remove });
      return ok(glossaryOut(g), `${a.glossary_id ? "Saved" : "Created"} "${g.name}" with ${g.entries.length} terms.`);
    },
  );

  tool(
    "delete_translation_glossary",
    { title: "Delete translation glossary", description: "Delete a translation glossary for everyone in the organization. Translations already made aren't changed. Confirm with the user first.", inputSchema: { glossary_id: z.string(), confirm_name: z.string().describe("The glossary's exact name, as a safety check") }, annotations: { destructiveHint: true } },
    async ({ glossary_id, confirm_name }: { glossary_id: string; confirm_name: string }) => {
      const { deleteGlossary, getGlossary } = await import("../../translation-glossaries");
      if ((await getGlossary(glossary_id)).name !== confirm_name) throw new Error("confirm_name doesn't match the glossary's name.");
      await deleteGlossary(user, glossary_id);
      return ok({ deleted: glossary_id });
    },
  );

  /* -------------------------------------------------------- live packages */

  const liveDownload = async (course_id: string, pkg: string) => {
    const sig = await new SignJWT({ pkg }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").setAudience("live-package").sign(sessionKey());
    return `${PUBLIC_URL}/api/courses/${course_id}/live/${pkg}?sig=${sig}`;
  };

  tool(
    "create_live_package",
    {
      title: "Create live package",
      description: "Create a live LMS package: a small zip uploaded to the LMS once that loads the published version of the course from this server at every launch. Later changes reach learners with publish_live_package, with no re-upload. Learners need a connection to this server; use export_course for an offline package. Returns a download link (valid 1 hour).",
      inputSchema: { course_id: z.string(), standard: z.enum(["scorm12", "scorm2004", "xapi", "cmi5"]).default("scorm12"), title: z.string().optional(), languages: LanguagesArg },
    },
    async ({ course_id, standard, title, languages }: { course_id: string; standard: "scorm12" | "scorm2004" | "xapi" | "cmi5"; title?: string; languages?: string[] }) => {
      await assertCourse(course_id, "edit");
      const { createLivePackage } = await import("../../live-packages");
      const p = await createLivePackage(user, course_id, standard, title, languages?.length ? await checkLanguages(course_id, languages) : undefined);
      return ok({ id: p.id, title: p.title, version: 1, download_url: await liveDownload(course_id, p.id), expires_in_minutes: 60 }, "Upload the zip to the LMS once. After changing the course, call publish_live_package so learners get the changes at their next launch.");
    },
  );

  tool(
    "list_live_packages",
    { title: "List live packages", description: "The course's live LMS packages: standard, published version and date, launches, whether each is turned off, its update options, the translations published with it (languages), anonymous results the players reported (finished includes passed and failed), and, for people who can edit the course, download_url to get its zip again (valid 1 hour).", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      const mayDownload = (await assertCourse(course_id)) !== "view" && user.role !== "VIEWER";
      const { listLivePackages } = await import("../../live-packages");
      const urls = new Map<string, string>();
      const packages = await listLivePackages(course_id);
      if (mayDownload) for (const p of packages) if (!p.revoked) urls.set(p.id, await liveDownload(course_id, p.id));
      return ok(packages.map((p) => ({ id: p.id, ...(urls.has(p.id) && { download_url: urls.get(p.id) }), title: p.title, standard: p.standard, version: p.version, published_at: p.publishedAt, launches: p.launches, turned_off: p.revoked, notify_updates: p.notifyUpdates, reset_on_update: p.resetOnUpdate, languages: p.languages, results: p.stats ? { launches_reported: p.stats.sessions, finished: p.stats.completed + p.stats.passed + p.stats.failed, passed: p.stats.passed, failed: p.stats.failed, average_score: p.stats.avgScore } : null })));
    },
  );

  tool(
    "publish_live_package",
    { title: "Publish live package update", description: "Publish the course as it is now to a live package: learners get it at their next launch. Their progress carries over (lessons are matched by id, so added or reordered lessons are fine). Translations published with it are updated from their current text too; languages changes which ones ([] for this course's language only). Validate the course first.", inputSchema: { course_id: z.string(), package_id: z.string(), languages: LanguagesArg } },
    async ({ course_id, package_id, languages }: { course_id: string; package_id: string; languages?: string[] }) => {
      await assertCourse(course_id, "edit");
      const { listLivePackages, publishLivePackage } = await import("../../live-packages");
      if (!(await listLivePackages(course_id)).some((p) => p.id === package_id)) throw new Error("That live package doesn't belong to this course.");
      const r = await publishLivePackage(user, package_id, languages ? await checkLanguages(course_id, languages) : undefined);
      return ok({ version: r.version, languages: r.languages }, `Published version ${r.version}.`);
    },
  );

  tool(
    "set_live_package_options",
    {
      title: "Set live package update options",
      description:
        "What returning learners get after you publish an update (from their next launch; no re-upload): notify_updates shows \"This course has been updated since your last visit\"; reset_on_update starts them again from the beginning (use only when an update makes old progress meaningless).",
      inputSchema: { course_id: z.string(), package_id: z.string(), notify_updates: z.boolean().optional(), reset_on_update: z.boolean().optional() },
    },
    async ({ course_id, package_id, notify_updates, reset_on_update }: { course_id: string; package_id: string; notify_updates?: boolean; reset_on_update?: boolean }) => {
      await assertCourse(course_id, "edit");
      const { listLivePackages, setLivePackageOptions } = await import("../../live-packages");
      if (!(await listLivePackages(course_id)).some((p) => p.id === package_id)) throw new Error("That live package doesn't belong to this course.");
      await setLivePackageOptions(user, package_id, { notifyUpdates: notify_updates, resetOnUpdate: reset_on_update });
      const p = (await listLivePackages(course_id)).find((x) => x.id === package_id)!;
      return ok({ package_id, notify_updates: p.notifyUpdates, reset_on_update: p.resetOnUpdate });
    },
  );

  tool(
    "turn_off_live_package",
    {
      title: "Turn off live package",
      description: "Withdraw a live package for good: learners who launch it are told the course has been withdrawn. This can't be undone (create a new package if needed). Confirm with the user first.",
      inputSchema: { course_id: z.string(), package_id: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ course_id, package_id }: { course_id: string; package_id: string }) => {
      await assertCourse(course_id, "edit");
      const { listLivePackages, revokeLivePackage } = await import("../../live-packages");
      if (!(await listLivePackages(course_id)).some((p) => p.id === package_id)) throw new Error("That live package doesn't belong to this course.");
      await revokeLivePackage(user, package_id);
      return ok({ package_id, turned_off: true });
    },
  );

  // Share links: a public web link to the published course, with results.
  const shareOf = async (course_id: string, share_id: string) => {
    const { listShareLinks } = await import("../../share-links");
    const l = (await listShareLinks(course_id)).find((x) => x.id === share_id);
    if (!l) throw new Error("That share link doesn't belong to this course.");
    return l;
  };
  const shareOut = (l: Awaited<ReturnType<typeof import("../../share-links").listShareLinks>>[number]) => ({
    id: l.id,
    url: l.url,
    status: l.status,
    version: l.version,
    published_at: l.publishedAt,
    guestbook: l.guestbook,
    expected_audience: l.expectedAudience,
    expires_at: l.expiresAt,
    views: l.views,
    notify_updates: l.notifyUpdates,
    reset_on_update: l.resetOnUpdate,
    has_password: l.hasPassword,
    languages: l.languages,
    results: l.stats ? { learners: l.stats.sessions, finished: l.stats.completed + l.stats.passed + l.stats.failed, passed: l.stats.passed, failed: l.stats.failed, average_score: l.stats.avgScore } : null,
  });

  tool(
    "create_share_link",
    {
      title: "Create share link",
      description:
        "Share the course as a public web link: anyone with the URL can take it in a browser, with no LMS. It shows the course as it is now; later changes reach learners with publish_share_link. guestbook: off (anonymous), name, or email (name and email; emails are shown only to owners and the link's creator). expected_audience sets the completion rate's denominator; expires_at (ISO date-time) ends the link. password (8–200 characters) makes learners enter it before the course opens; give it to them separately from the link. languages publishes translations on the same link (learners choose at launch; add ?lang=fr to the URL to open one directly). Confirm with the user before sharing a course publicly.",
      inputSchema: { course_id: z.string(), guestbook: z.enum(["off", "name", "email"]).default("off"), expected_audience: z.number().int().min(1).optional(), expires_at: z.string().optional(), title: z.string().optional(), password: z.string().min(8).max(200).optional(), languages: LanguagesArg },
    },
    async ({ course_id, guestbook, expected_audience, expires_at, title, password, languages }: { course_id: string; guestbook: "off" | "name" | "email"; expected_audience?: number; expires_at?: string; title?: string; password?: string; languages?: string[] }) => {
      await assertCourse(course_id, "edit");
      const { createShareLink } = await import("../../share-links");
      const l = await createShareLink(user, course_id, { guestbook, expectedAudience: expected_audience ?? null, expiresAt: expires_at ?? null, title, password, languages: languages?.length ? await checkLanguages(course_id, languages) : undefined });
      return ok({ id: l.id, url: l.url, guestbook, has_password: !!password, languages: l.languages }, "Send the URL to learners. After changing the course, call publish_share_link so they get the changes.");
    },
  );

  tool(
    "list_share_links",
    { title: "List share links", description: "The course's share links: URL, status (live, off, expired), published version, guestbook, expected audience, expiry, views and summary results (learners, finished, passed, failed, average score).", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const { listShareLinks } = await import("../../share-links");
      return ok((await listShareLinks(course_id)).map(shareOut));
    },
  );

  tool(
    "get_share_results",
    {
      title: "Get share link results",
      description:
        "A share link's results for analysis: views, learners, completion rate (against the expected audience when set), average score, and one row per learner (name from the guestbook, email only for owners and the link's creator, status, progress 0..1, best score, started and last active). Use it to summarize how a course is doing and suggest improvements. Survey answers are in get_survey_results.",
      inputSchema: { course_id: z.string(), share_id: z.string(), limit: z.number().int().min(1).max(1000).default(200), offset: OffsetArg },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, share_id, limit, offset }: { course_id: string; share_id: string; limit: number; offset: number }) => {
      await assertCourse(course_id);
      await shareOf(course_id, share_id);
      const { shareResults } = await import("../../share-links");
      const r = await shareResults(user, share_id);
      return ok({
        url: r.url,
        status: r.status,
        guestbook: r.guestbook,
        views: r.views,
        learners: r.learners,
        finished: r.finished,
        passed: r.passed,
        failed: r.failed,
        expected_audience: r.expectedAudience,
        completion_rate: r.completionRate,
        average_score: r.avgScore,
        average_progress: r.avgProgress,
        learner_rows: r.rows.slice(offset, offset + limit).map((x) => ({ name: x.name, ...(r.showsEmails && { email: x.email }), status: x.status, progress: x.progress, score: x.score, version: x.version, started_at: x.startedAt, last_active_at: x.lastActiveAt })),
        truncated: r.rows.length > offset + limit,
        ...(r.rows.length > offset + limit && { next_offset: offset + limit }),
      });
    },
  );

  tool(
    "update_share_link",
    {
      title: "Update share link",
      description: "Change a share link's settings: guestbook (off, name, email), expected_audience (null clears it), expires_at (ISO date-time; null clears it), notify_updates and reset_on_update (what returning learners get after publish_share_link), password (sets or changes it, 8–200 characters; null removes it; changing or removing it signs out everyone who entered the old one).",
      inputSchema: { course_id: z.string(), share_id: z.string(), guestbook: z.enum(["off", "name", "email"]).optional(), expected_audience: z.number().int().min(1).nullable().optional(), expires_at: z.string().nullable().optional(), notify_updates: z.boolean().optional(), reset_on_update: z.boolean().optional(), password: z.string().min(8).max(200).nullable().optional() },
    },
    async (a: { course_id: string; share_id: string; guestbook?: "off" | "name" | "email"; expected_audience?: number | null; expires_at?: string | null; notify_updates?: boolean; reset_on_update?: boolean; password?: string | null }) => {
      await assertCourse(a.course_id, "edit");
      await shareOf(a.course_id, a.share_id);
      const { updateShareLink } = await import("../../share-links");
      const { setLivePackageOptions } = await import("../../live-packages");
      await updateShareLink(user, a.share_id, { guestbook: a.guestbook, expectedAudience: a.expected_audience, expiresAt: a.expires_at, password: a.password });
      if (a.notify_updates !== undefined || a.reset_on_update !== undefined) await setLivePackageOptions(user, a.share_id, { notifyUpdates: a.notify_updates, resetOnUpdate: a.reset_on_update });
      return ok(shareOut(await shareOf(a.course_id, a.share_id)));
    },
  );

  tool(
    "publish_share_link",
    { title: "Publish share link update", description: "Publish the course as it is now to a share link: learners get it the next time they open the link, keeping their progress. Translations published with it are updated from their current text too; languages changes which ones ([] for this course's language only). Validate the course first.", inputSchema: { course_id: z.string(), share_id: z.string(), languages: LanguagesArg } },
    async ({ course_id, share_id, languages }: { course_id: string; share_id: string; languages?: string[] }) => {
      await assertCourse(course_id, "edit");
      await shareOf(course_id, share_id);
      const { publishLivePackage } = await import("../../live-packages");
      const r = await publishLivePackage(user, share_id, languages ? await checkLanguages(course_id, languages) : undefined);
      return ok({ version: r.version, languages: r.languages }, `Published version ${r.version}.`);
    },
  );

  tool(
    "turn_off_share_link",
    {
      title: "Turn off or delete share link",
      description: "Withdraw a share link: people who open it are told the course was withdrawn; its results stay. With delete: true, also delete everything it collected (progress, guest names and emails, survey answers). Neither can be undone. Confirm with the user first.",
      inputSchema: { course_id: z.string(), share_id: z.string(), delete: z.boolean().default(false) },
      annotations: { destructiveHint: true },
    },
    async ({ course_id, share_id, delete: del }: { course_id: string; share_id: string; delete: boolean }) => {
      await assertCourse(course_id, "edit");
      await shareOf(course_id, share_id);
      if (del) {
        const { deleteShareLink } = await import("../../share-links");
        await deleteShareLink(user, share_id);
        return ok({ share_id, deleted: true });
      }
      const { revokeLivePackage } = await import("../../live-packages");
      await revokeLivePackage(user, share_id);
      return ok({ share_id, turned_off: true });
    },
  );

}
