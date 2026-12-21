/** Screens by age and recapture reminders, against a small fake database. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const DAY = 86_400_000;
const now = new Date("2026-12-22T12:00:00Z");
const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * DAY);

type Col = { id: string; name: string; createdById: string; recaptureEveryDays: number | null; recaptureRemindedAt: Date | null };
const state = { cols: [] as Col[], caps: [] as Record<string, unknown>[], lps: [] as { courseId: string; _count: { _all: number } }[] };
const notices: { to: string[]; title: string; href?: string }[] = [];

vi.mock("./db", () => ({
  prisma: {
    webCapture: { findMany: async ({ where }: { where: { collectionId?: string } }) => state.caps.filter((c) => !where.collectionId || (c.collection as { id: string }).id === where.collectionId) },
    livePackage: { groupBy: async () => state.lps },
    webCaptureCollection: {
      findMany: async () => state.cols.filter((c) => c.recaptureEveryDays !== null),
      updateMany: async ({ where, data }: { where: { id: string; recaptureRemindedAt: Date | null }; data: { recaptureRemindedAt: Date } }) => {
        const c = state.cols.find((x) => x.id === where.id && x.recaptureRemindedAt === where.recaptureRemindedAt);
        if (!c) return { count: 0 };
        c.recaptureRemindedAt = data.recaptureRemindedAt;
        return { count: 1 };
      },
    },
  },
}));
vi.mock("./image-usage", () => ({
  findImageUsage: async (srcs: string[]) => new Map(srcs.map((s) => [s, s === "/assets/a1" ? [{ courseId: "c1", courseTitle: "Onboarding", path: [] }] : []])),
}));
vi.mock("./notify", () => ({
  notify: async (to: string[], n: { title: string; href?: string }) => void notices.push({ to: [...to], title: n.title, href: n.href }),
  ownerIds: async () => ["owner"],
}));

const { screensReport, recaptureReminderTick } = await import("./capture-report");

const cap = (id: string, daysAgo: number, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Screen ${id}`,
  position: 1,
  url: "https://app.example/x",
  version: 2,
  recapture: null,
  createdAt: at(daysAgo + 5),
  collection: { id: "col1", name: "Admin console" },
  versions: [{ createdAt: at(daysAgo) }],
  images: [],
  ...extra,
});

beforeEach(() => {
  notices.length = 0;
  state.cols = [{ id: "col1", name: "Admin console", createdById: "maker", recaptureEveryDays: 60, recaptureRemindedAt: null }];
  state.caps = [cap("old", 95, { images: [{ key: "a1", captureVersion: 1 }] }), cap("new", 3), cap("mid", 61, { recapture: { pending: true } })];
  state.lps = [{ courseId: "c1", _count: { _all: 2 } }];
});

describe("screensReport", () => {
  it("lists screens oldest first with their courses, behind count and live packages", async () => {
    const rows = await screensReport({ now });
    expect(rows.map((r) => [r.id, r.days])).toEqual([
      ["old", 95],
      ["mid", 61],
      ["new", 3],
    ]);
    expect(rows[0]).toMatchObject({ courses: [{ id: "c1", title: "Onboarding" }], behind: 1, livePackages: 2, waiting: false });
    expect(rows[1]!.waiting).toBe(true);
    expect(rows[2]).toMatchObject({ courses: [], behind: 0, livePackages: 0 });
  });
});

describe("recaptureReminderTick", () => {
  it("reminds once per period about screens past the age, skipping ones with a recapture waiting", async () => {
    expect(await recaptureReminderTick(now)).toBe(1);
    expect(notices).toHaveLength(1);
    expect(notices[0]!.title).toBe("1 screen in “Admin console” not recaptured in 60 days");
    expect(notices[0]!.to).toEqual(["maker", "owner"]);
    expect(notices[0]!.href).toBe("/captures/report?collection=col1&older=60");
    // Not again within the period.
    expect(await recaptureReminderTick(new Date(now.getTime() + 10 * DAY))).toBe(0);
    // Again after it.
    expect(await recaptureReminderTick(new Date(now.getTime() + 61 * DAY))).toBe(1);
  });

  it("stays quiet when reminders are off or nothing is old enough", async () => {
    state.cols[0]!.recaptureEveryDays = null;
    expect(await recaptureReminderTick(now)).toBe(0);
    state.cols[0]!.recaptureEveryDays = 180;
    expect(await recaptureReminderTick(now)).toBe(0);
  });
});
