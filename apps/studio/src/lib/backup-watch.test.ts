import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const s = { last: null as Date | null, notices: [] as { at: Date; title: string; to: string[] }[], now: Date.now() };
vi.mock("./org-context", () => ({ withOrg: (_o: string, fn: () => unknown) => fn() }));
vi.mock("./orgs", () => ({ homeOrgId: async () => "home" }));
vi.mock("./notify", () => ({ notify: async (to: string[], n: { title: string }) => void s.notices.push({ at: new Date(s.now), title: n.title, to }) }));
vi.mock("./db", () => ({
  rootPrisma: {
    auditEvent: { findFirst: async () => (s.last ? { at: s.last } : null) },
    notification: { findFirst: async ({ where }: { where: { createdAt: { gt: Date } } }) => s.notices.find((n) => n.at > where.createdAt.gt) ?? null },
    membership: { findMany: async () => [{ userId: "olu" }] },
  },
}));
const { backupWatchTick } = await import("./backup-watch");
const H = 3_600_000;
const tick = (hours: number, since = s.now) => ((s.now += hours * H), backupWatchTick(s.now, since));

beforeEach(() => {
  Object.assign(s, { last: null, notices: [], now: Date.UTC(2026, 11, 20, 3) });
  process.env.BACKUP_REPORT_SECRET = "x".repeat(32);
});

describe("backupWatchTick", () => {
  it("stays quiet while backups arrive, and on installs that don't report them", async () => {
    s.last = new Date(s.now);
    expect(await tick(25)).toBe(false);
    delete process.env.BACKUP_REPORT_SECRET;
    expect(await tick(100)).toBe(false);
    expect(s.notices).toEqual([]);
  });
  it("tells the owners when they stop, once a day, until one arrives", async () => {
    s.last = new Date(s.now);
    expect(await tick(49)).toBe(true);
    expect(s.notices[0]).toMatchObject({ title: "No backup for 2 days", to: ["olu"] });
    expect(await tick(1)).toBe(false);
    expect(await tick(24)).toBe(true);
    s.last = new Date(s.now);
    expect(await tick(25)).toBe(false);
  });
  it("gives a new install its first night", async () => {
    const since = s.now;
    expect(await tick(20, since)).toBe(false);
    expect(await tick(20, since)).toBe(true);
    expect(s.notices[0]!.title).toBe("No nightly backup has arrived");
  });
});
