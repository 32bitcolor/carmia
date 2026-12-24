import { addBank, deleteBank, editBankArray, editLessonArray, setBankField, setLessonField, readCourse } from "@carmia/collab";
import { createLibraryBank, deleteLibraryBank, getLibraryBank, listLibraryBanks, updateLibraryBank } from "../../library-banks";
import { z } from "zod";
import { QuizSettings } from "@carmia/schema";
import { IGNORED_NOTE, saidIgnored, unknownPaths } from "../given";
import { compactSchema } from "../schema-text";
import { type ToolContext, fail, ok, withIds } from "../shared";

export function registerQuizTools({ user, tool, live, assertCourse }: ToolContext) {
  /* -------------------------------------------------------------- quizzes */

  tool(
    "get_question_schema",
    { title: "Question schema", description: "How to write questions for knowledge checks, quizzes and banks: the JSON Schema, quiz settings, and an example of each kind (single, multiple, fill-in, matching, ordering, hotspot, numeric, likert, reflection).", annotations: { readOnlyHint: true } },
    async () => {
      const { Question, QuestionKind, starterQuestion } = await import("@carmia/schema");
      return ok({
        ...compactSchema({ question_schema: Question, quiz_settings_schema: QuizSettings.omit({ questions: true }) }),
        examples: Object.fromEntries(QuestionKind.options.map((k) => [k, starterQuestion(k)])),
        notes: "single: exactly one choice correct. multiple: one or more correct. fill-in: list every accepted spelling in answers (case-insensitive unless caseSensitive). matching: pairs of prompt→match, shown shuffled. ordering: sequence in the CORRECT order, shown shuffled. hotspot: needs image plus regions (x, y, w, h as 0–1 fractions of the image, a descriptive label each, at least one correct, add distractor regions). numeric: numeric.answer with numeric.tolerance, input 'field' or 'slider' (min/max/step/unit). likert: a statement rated on scale.points (3–7) between scale.low and scale.high; no right answer, never scored. reflection: free text, optional sampleAnswer shown afterwards and minWords; never scored. confidence: true asks How sure are you? before submitting (scored kinds). Quiz skipLessons makes the quiz a pre-test: passing completes those lessons. A knowledge-check block takes the same fields as content (plus bankId to show a random bank question).",
      });
    },
  );

  tool(
    "update_quiz",
    {
      title: "Update quiz",
      description:
        "Change a quiz lesson. settings: only the ones you give change: passingScore (percent), attempts (0 = no limit), shuffleQuestions, shuffleAnswers, feedback (each|end), answerReveal (all|selected|none: what's marked after each question), reveal (always|after-pass|never: the review at the end), retryMissedOnly, requirePass, skipLessons (a pre-test: lesson ids a pass completes), countInLessons, continueStyle, colors, draws ([{ bankId, count }]). Time: timeLimit (minutes, 0 = none), timerDisplay (remaining|elapsed|elapsed-total|hidden) and moreTime (learners can choose extra time or none; on by default, turn off only when the limit is what's tested). questions replaces them all, add_questions appends; to change one question or answer use edit_content with lesson_id.",
      inputSchema: {
        course_id: z.string(),
        lesson_id: z.string(),
        settings: z.record(z.string(), z.unknown()).optional(),
        questions: z.array(z.record(z.string(), z.unknown())).optional().describe("Replaces every question"),
        add_questions: z.array(z.record(z.string(), z.unknown())).optional(),
      },
      annotations: { destructiveHint: true },
    },
    async ({ course_id, lesson_id, settings, questions, add_questions }: { course_id: string; lesson_id: string; settings?: Record<string, unknown>; questions?: Record<string, unknown>[]; add_questions?: Record<string, unknown>[] }) => {
      const names = Object.keys(QuizSettings.shape).filter((k) => k !== "questions");
      const { questions: misplaced, ...set } = settings ?? {};
      if (misplaced) return fail("Give questions as the tool's own questions (replaces them all) or add_questions, not inside settings.");
      const unknown = Object.keys(set).filter((k) => !names.includes(k));
      if (unknown.length) return fail(`No quiz setting ${unknown.join(", ")}. The settings: ${names.join(", ")}.`);
      const { quiz, ignored } = await live(
        course_id,
        (doc) => {
          const lesson = readCourse(doc).lessons.find((l) => l.id === lesson_id);
          if (!lesson) throw new Error(`No lesson ${lesson_id}`);
          if (lesson.type !== "quiz") throw new Error(`"${lesson.title}" isn't a quiz lesson.`);
          for (const [k, v] of Object.entries(set)) setLessonField(doc, lesson_id, ["quiz", k], v === null ? undefined : withIds(v));
          if (questions) setLessonField(doc, lesson_id, ["quiz", "questions"], withIds(questions));
          for (const q of add_questions ?? []) editLessonArray(doc, lesson_id, ["quiz", "questions"], { insert: withIds([q])[0] });
          const quiz = readCourse(doc).lessons.find((l) => l.id === lesson_id)!.quiz!;
          return { quiz, ignored: [...unknownPaths(questions, quiz.questions.slice(0, questions?.length), "questions"), ...unknownPaths(add_questions, quiz.questions.slice(-(add_questions?.length || 1)), "add_questions")] };
        },
        true,
      );
      return ok({ passingScore: quiz.passingScore, questions: quiz.questions.length, draws: quiz.draws, ...saidIgnored(ignored) }, `Quiz updated. validate_course checks every answer key.${ignored.length ? ` ${IGNORED_NOTE}` : ""}`);
    },
  );

  tool(
    "create_question_bank",
    { title: "Create question bank", description: "Add a pool of questions to a course. Quizzes draw random questions from it (update_quiz settings.draws: [{ bankId, count }]) and knowledge checks can show one at random (content.bankId).", inputSchema: { course_id: z.string(), title: z.string().min(1), questions: z.array(z.record(z.string(), z.unknown())).default([]) } },
    async ({ course_id, title, questions }: { course_id: string; title: string; questions: Record<string, unknown>[] }) => {
      await assertCourse(course_id, "edit");
      const id = await live(course_id, (doc) => addBank(doc, { title, questions: withIds(questions) }), true);
      return ok({ bank_id: id, questions: questions.length });
    },
  );

  tool(
    "update_question_bank",
    { title: "Update question bank", description: "Rename a bank, replace or append its questions, or delete it. A bank linked to the question library (libraryId in get_course) can't be edited here: change it with update_library_bank and refresh the course with use_library_bank, or pass unlink: true to make it this course's own. To change one question, use edit_content with bank_id.", inputSchema: { course_id: z.string(), bank_id: z.string(), title: z.string().optional(), questions: z.array(z.record(z.string(), z.unknown())).optional().describe("Replaces every question"), add_questions: z.array(z.record(z.string(), z.unknown())).optional(), unlink: z.boolean().optional().describe("Detach from the question library so it can be edited here"), delete: z.boolean().optional() }, annotations: { destructiveHint: true } },
    async ({ course_id, bank_id, title, questions, add_questions, unlink, delete: del }: { course_id: string; bank_id: string; title?: string; questions?: Record<string, unknown>[]; add_questions?: Record<string, unknown>[]; unlink?: boolean; delete?: boolean }) => {
      await assertCourse(course_id, "edit");
      await live(
        course_id,
        (doc) => {
          if (del) return deleteBank(doc, bank_id);
          const current = readCourse(doc).banks.find((b) => b.id === bank_id);
          if (!current) throw new Error(`No question bank ${bank_id}`);
          if (unlink) {
            setBankField(doc, bank_id, ["libraryId"], undefined);
            setBankField(doc, bank_id, ["libraryVersion"], undefined);
          } else if (current.libraryId && (title || questions || add_questions)) throw new Error(`"${current.title}" is linked to the question library. Edit it there (update_library_bank) and refresh this course with use_library_bank, or pass unlink: true to edit it here.`);
          if (title) setBankField(doc, bank_id, ["title"], title);
          if (questions) setBankField(doc, bank_id, ["questions"], withIds(questions));
          for (const q of add_questions ?? []) editBankArray(doc, bank_id, ["questions"], { insert: withIds([q])[0] });
        },
        true,
      );
      return ok({ bank_id, deleted: !!del });
    },
  );

  /* -------------------------------------------------------- question library */

  tool(
    "list_library_banks",
    { title: "List library question banks", description: "The organization's shared question library. Add one to a course with use_library_bank; courses hold a linked copy and update it when they choose.", inputSchema: {}, annotations: { readOnlyHint: true } },
    async () => ok({ banks: (await listLibraryBanks()).map((b) => ({ id: b.id, title: b.title, description: b.description, version: b.version, questions: b.questions, updated: b.updatedAt })) }),
  );

  tool(
    "get_library_bank",
    { title: "Get library question bank", description: "A library bank with its questions in full, to read, reuse or revise (update_library_bank replaces its questions, so start from these).", inputSchema: { library_bank_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ library_bank_id }: { library_bank_id: string }) => {
      const b = await getLibraryBank(library_bank_id);
      if (!b) return fail(`No library bank ${library_bank_id}. Use list_library_banks.`);
      return ok({ id: b.id, title: b.title, description: b.description, version: b.version, created_by: b.createdBy, updated: b.updatedAt, questions: b.items });
    },
  );

  tool(
    "delete_library_bank",
    { title: "Delete library question bank", description: "Remove a bank from the shared library for everyone. Courses that use it keep their copies. Only the person who created it or an organization owner can, and it can't be undone. Confirm with the user first.", inputSchema: { library_bank_id: z.string(), confirm_title: z.string().describe("The bank's exact title, as a safety check") }, annotations: { destructiveHint: true } },
    async ({ library_bank_id, confirm_title }: { library_bank_id: string; confirm_title: string }) => {
      const b = await getLibraryBank(library_bank_id);
      if (!b) return fail(`No library bank ${library_bank_id}. Use list_library_banks.`);
      if (b.title !== confirm_title) return fail(`confirm_title doesn't match. The bank is titled "${b.title}".`);
      await deleteLibraryBank(user, library_bank_id);
      return ok({ deleted: library_bank_id });
    },
  );

  tool(
    "create_library_bank",
    { title: "Create library question bank", description: "Add a bank of questions to the shared library (see get_question_schema for question shapes). Then use_library_bank puts it in a course.", inputSchema: { title: z.string().min(1), description: z.string().optional(), questions: z.array(z.record(z.string(), z.unknown())).default([]) } },
    async ({ title, description, questions }: { title: string; description?: string; questions: Record<string, unknown>[] }) => {
      const r = await createLibraryBank(user, { title, description, questions: withIds(questions) });
      return ok({ library_bank_id: r.id, version: r.version, questions: questions.length });
    },
  );

  tool(
    "update_library_bank",
    { title: "Update library question bank", description: "Rename a library bank, replace its questions, or append more. This makes a new version; courses using the bank are offered the update and keep their current copy until they take it (use_library_bank).", inputSchema: { library_bank_id: z.string(), title: z.string().optional(), description: z.string().optional(), questions: z.array(z.record(z.string(), z.unknown())).optional().describe("Replaces every question"), add_questions: z.array(z.record(z.string(), z.unknown())).optional() }, annotations: { destructiveHint: true } },
    async ({ library_bank_id, title, description, questions, add_questions }: { library_bank_id: string; title?: string; description?: string; questions?: Record<string, unknown>[]; add_questions?: Record<string, unknown>[] }) => {
      const cur = await getLibraryBank(library_bank_id);
      if (!cur) return fail(`No library bank ${library_bank_id}. Use list_library_banks.`);
      const next = questions ? withIds(questions) : add_questions ? [...cur.items, ...withIds(add_questions)] : undefined;
      const r = await updateLibraryBank(user, library_bank_id, { title, description, questions: next }, cur.version);
      return ok({ library_bank_id, version: r.version, questions: (next ?? cur.items).length });
    },
  );

  tool(
    "use_library_bank",
    { title: "Use a library question bank in a course", description: "Add a library bank to a course as a linked copy, or, if the course already has it, update that copy to the latest version. Quizzes then draw from it with settings.draws: [{ bankId, count }] using the returned bank_id.", inputSchema: { course_id: z.string(), library_bank_id: z.string() } },
    async ({ course_id, library_bank_id }: { course_id: string; library_bank_id: string }) => {
      await assertCourse(course_id, "edit");
      const lib = await getLibraryBank(library_bank_id);
      if (!lib) return fail(`No library bank ${library_bank_id}. Use list_library_banks.`);
      const result = await live(
        course_id,
        (doc) => {
          const have = readCourse(doc).banks.find((b) => b.libraryId === library_bank_id);
          if (!have) return { bank_id: addBank(doc, { title: lib.title, questions: lib.items, libraryId: lib.id, libraryVersion: lib.version }), action: "added" };
          setBankField(doc, have.id, ["title"], lib.title);
          setBankField(doc, have.id, ["questions"], lib.items);
          setBankField(doc, have.id, ["libraryVersion"], lib.version);
          return { bank_id: have.id, action: have.libraryVersion === lib.version ? "already current" : "updated" };
        },
        true,
      );
      return ok({ ...result, version: lib.version, questions: lib.items.length });
    },
  );

  tool(
    "save_bank_to_library",
    { title: "Save a course's bank to the library", description: "Share one of a course's question banks with the whole organization. The course's bank becomes linked to the new library bank.", inputSchema: { course_id: z.string(), bank_id: z.string(), description: z.string().optional() } },
    async ({ course_id, bank_id, description }: { course_id: string; bank_id: string; description?: string }) => {
      await assertCourse(course_id, "edit");
      const bank = (await live(course_id, (doc) => readCourse(doc))).banks.find((b) => b.id === bank_id);
      if (!bank) return fail(`No question bank ${bank_id} in that course.`);
      if (bank.libraryId) return fail(`"${bank.title}" is already linked to the library.`);
      const r = await createLibraryBank(user, { title: bank.title, description, questions: bank.questions });
      await live(course_id, (doc) => (setBankField(doc, bank_id, ["libraryId"], r.id), setBankField(doc, bank_id, ["libraryVersion"], r.version)), true);
      return ok({ library_bank_id: r.id, version: r.version, questions: bank.questions.length });
    },
  );

}
