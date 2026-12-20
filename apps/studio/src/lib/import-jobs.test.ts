import { describe, expect, it } from "vitest";
import { BULK_LIMITS, batchSummary, fileProblem, isJunkPath, jobProgress, nextSlot, planFolder, QUEUE, recovery, type BatchView, type JobView } from "./import-jobs";

const job = (p: Partial<JobView>): JobView => ({ id: "j", name: "a.docx", size: 1, status: "queued", uploaded: 0, parentId: null, courseId: null, title: null, format: null, lessons: 0, blocks: 0, images: 0, warnings: [], error: null, canRetry: false, ...p });
const batch = (jobs: JobView[]): BatchView => ({ id: "b", createdAt: "", folder: null, kit: null, notes: [], jobs });

describe("file checks", () => {
  it("accepts course files and explains the rest", () => {
    expect(fileProblem("a.docx", 10)).toBeNull();
    expect(fileProblem("export.ZIP", 10)).toBeNull();
    expect(fileProblem("old.ppt", 10)).toMatch(/Save the file as \.docx or \.pptx/);
    expect(fileProblem("photo.png", 10)).toMatch(/isn't supported/);
    expect(fileProblem("a.md", 0)).toMatch(/empty/);
    expect(fileProblem("big.zip", BULK_LIMITS.fileBytes + 1)).toMatch(/larger than 600 MB/);
  });
  it("ignores folder junk", () => {
    expect(isJunkPath("x/.DS_Store")).toBe(true);
    expect(isJunkPath("__MACOSX/a.docx")).toBe(true);
    expect(isJunkPath(".git/config")).toBe(true);
    expect(isJunkPath("Courses/a.docx")).toBe(false);
  });
});

describe("planFolder", () => {
  it("zips unzipped Rise exports, keeps documents, pairs Markdown with its pictures, lists the rest", () => {
    const plan = planFolder([
      "Exports/Safety/index.html",
      "Exports/Safety/lib/main.js",
      "Exports/Safety/assets/pic.png",
      "Exports/Scorm/scormcontent/index.html",
      "Exports/Scorm/scormcontent/assets/a.png",
      "Exports/Scorm/imsmanifest.xml",
      "Exports/Policy.docx",
      "Exports/old.zip",
      "Exports/Notes/notes.md",
      "Exports/Notes/shot.png",
      "Exports/plain.md",
      "Exports/readme.txt",
      "Exports/budget.xlsx",
      "Exports/.DS_Store",
    ]);
    expect(plan.items).toEqual([
      { kind: "zip", name: "Safety.zip", root: "Exports/Safety/", paths: ["Exports/Safety/index.html", "Exports/Safety/lib/main.js", "Exports/Safety/assets/pic.png"] },
      { kind: "zip", name: "Scorm.zip", root: "Exports/Scorm/", paths: ["Exports/Scorm/scormcontent/index.html", "Exports/Scorm/scormcontent/assets/a.png", "Exports/Scorm/imsmanifest.xml"] },
      { kind: "file", path: "Exports/Policy.docx" },
      { kind: "file", path: "Exports/old.zip" },
      { kind: "zip", name: "notes.zip", root: "Exports/Notes/", paths: ["Exports/Notes/notes.md", "Exports/Notes/shot.png"] },
      { kind: "file", path: "Exports/plain.md" },
    ]);
    expect(plan.skipped).toEqual(["Exports/readme.txt", "Exports/budget.xlsx"]);
  });
  it("a chosen folder that is itself a Rise export is one course", () => {
    const plan = planFolder(["MyCourse/index.html", "MyCourse/lib/x.js"]);
    expect(plan.items).toEqual([{ kind: "zip", name: "MyCourse.zip", root: "MyCourse/", paths: ["MyCourse/index.html", "MyCourse/lib/x.js"] }]);
  });
});

describe("progress", () => {
  it("weights upload as half, then each stage", () => {
    expect(jobProgress(job({ status: "uploading", uploaded: 0.5 }))).toBe(0.25);
    expect(jobProgress(job({ status: "converting" }))).toBe(0.7);
    expect(jobProgress(job({ status: "failed" }))).toBe(1);
  });
  it("summarizes a batch, leaving out zip containers", () => {
    const s = batchSummary(
      batch([
        job({ id: "1", status: "done", warnings: [{ kind: "changed", level: "warning", text: "x" }, { kind: "check", level: "info", text: "y" }] }),
        job({ id: "2", status: "failed" }),
        job({ id: "3", status: "done", format: "bundle" }),
        job({ id: "4", status: "converting", parentId: "3" }),
      ]),
    );
    expect(s).toMatchObject({ total: 3, done: 1, failed: 1, active: 1, warnings: 1 });
    expect(s.progress).toBeCloseTo((1 + 1 + 0.7) / 3);
  });
});

describe("queue rules", () => {
  it("fills up to the concurrency limit, one big file at a time", () => {
    expect(nextSlot([], 3)).toEqual({ maxSize: Infinity });
    expect(nextSlot([10, 10, 10], 3)).toBeNull();
    expect(nextSlot([QUEUE.heavyBytes + 1], 3)).toEqual({ maxSize: QUEUE.heavyBytes });
    expect(nextSlot([5], 3)).toEqual({ maxSize: Infinity });
  });
  it("resumes interrupted jobs a few times, then fails them plainly", () => {
    expect(recovery({ attempts: 1 }, true)).toEqual({ action: "resume" });
    expect(recovery({ attempts: QUEUE.maxAttempts }, true)).toMatchObject({ action: "fail", error: expect.stringMatching(/interrupted several times/) });
    expect(recovery({ attempts: 1 }, false)).toMatchObject({ action: "fail", error: expect.stringMatching(/choose the file again/) });
  });
});
