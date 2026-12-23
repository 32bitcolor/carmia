/** Runs: one at a time per app, screens in order, stops when signed out, picked up after a restart, and the schedule. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
type Run = { id: string; collectionId: string; trigger: string; status: string; note: string; items: { id: string; state: string; note?: string }[]; startedById: string; aliveAt: Date; finishedAt: Date | null };
type Col = { id: string; name: string; appConnectionId: string | null; createdById: string; serverSchedule: string; serverScheduledAt: Date | null; appConnection: { name: string; status: string; credentials: unknown } | null; captures: { id: string; name: string; position: number; kind: string }[] };
const db = { runs: [] as Run[], cols: [] as Col[], waiting: new Set<string>(), gone: new Set<string>() };
const state = { on: true, results: {} as Record<string, unknown>, calls: [] as string[], notices: [] as { to: string[]; title: string }[], members: [] as { userId: string; role: string; user: object }[] };

vi.mock("./app-connections", () => ({ serverRecaptureOn: async () => state.on }));
vi.mock("./audit", () => ({ audit: async () => {} }));
vi.mock("./org-context", () => ({ withOrg: (_o: string, fn: () => unknown) => fn() }));
vi.mock("./notify", () => ({ notify: async (to: string[], n: { title: string }) => void state.notices.push({ to, title: n.title }) }));
vi.mock("./server-recapture", () => ({
  recaptureFromServer: async (_u: unknown, id: string) => {
    state.calls.push(id);
    const r = state.results[id];
    if (r instanceof Error) throw r;
    return r ?? { ok: true, unchanged: true };
  },
}));
const matches = (r: Run, w: Record<string, unknown>) => (!w.id || r.id === w.id) && (!w.status || r.status === w.status) && (!(w.aliveAt instanceof Date) || +r.aliveAt === +w.aliveAt) && (!(w.aliveAt as { lt?: Date })?.lt || r.aliveAt < (w.aliveAt as { lt: Date }).lt);
vi.mock("./db", () => ({
  rootPrisma: { membership: { findMany: async ({ where }: { where: { OR: [{ userId: string }] } }) => state.members.filter((m) => (m.userId === where.OR[0].userId && m.role !== "VIEWER") || m.role === "OWNER") } },
  prisma: {
    webCaptureCollection: {
      findUnique: async ({ where }: { where: { id: string } }) => db.cols.find((c) => c.id === where.id) ?? null,
      findMany: async () => db.cols.filter((c) => c.serverSchedule !== "off" && c.appConnectionId && c.serverScheduledAt).map((c) => ({ ...c })),
      update: async ({ where, data }: { where: { id: string }; data: object }) => Object.assign(db.cols.find((c) => c.id === where.id)!, data),
      updateMany: async ({ where, data }: { where: { id: string; serverScheduledAt: Date }; data: object }) => {
        const c = db.cols.find((x) => x.id === where.id && +x.serverScheduledAt! === +where.serverScheduledAt);
        return c ? (Object.assign(c, data), { count: 1 }) : { count: 0 };
      },
    },
    webCapture: { findUnique: async ({ where }: { where: { id: string } }) => (db.gone.has(where.id) ? null : { recapture: db.waiting.has(where.id) ? {} : null }) },
    serverRecaptureRun: {
      create: async ({ data }: { data: Partial<Run> }) => (db.runs.push({ id: `run${db.runs.length + 1}`, status: "running", note: "", aliveAt: new Date(), finishedAt: null, ...data } as Run), db.runs.at(-1)),
      findFirst: async ({ where }: { where: { collection: { appConnectionId: string } } }) => {
        const r = db.runs.find((x) => x.status === "running" && db.cols.find((c) => c.id === x.collectionId)?.appConnectionId === where.collection.appConnectionId);
        return r ? { ...r, collection: { name: db.cols.find((c) => c.id === r.collectionId)!.name } } : null;
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const r = db.runs.find((x) => x.id === where.id);
        return r ? { ...r, collection: db.cols.find((c) => c.id === r.collectionId) } : null;
      },
      findMany: async ({ where }: { where: Record<string, unknown> }) => db.runs.filter((r) => matches(r, where)),
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: object }) => {
        const hit = db.runs.filter((r) => matches(r, where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      },
    },
  },
}));

const { cancelRun, runTick, setRunSchedule, startRun } = await import("./server-recapture-runs");
const ada = { id: "ada", name: "Ada", role: "EDITOR", orgId: "org1" } as never;
const col = (id: string, over: Partial<Col> = {}): Col => ({ id, name: id, appConnectionId: "app", createdById: "ada", serverSchedule: "off", serverScheduledAt: null, appConnection: { name: "Console", status: "connected", credentials: null }, captures: [1, 2, 3].map((n) => ({ id: `${id}-${n}`, name: `S${n}`, position: n, kind: "web" })), ...over });
const settle = () => new Promise((r) => setTimeout(r, 30));
const DAY = 86_400_000;

beforeEach(() => {
  Object.assign(db, { runs: [], cols: [col("a"), col("b")], waiting: new Set(), gone: new Set() });
  Object.assign(state, { on: true, results: {}, calls: [], notices: [], members: [{ userId: "ada", role: "EDITOR", user: { id: "ada", name: "Ada", email: "a@x" } }, { userId: "olu", role: "OWNER", user: { id: "olu", name: "Olu", email: "o@x" } }] });
});

describe("a run", () => {
  it("goes through the screens in order and says what came of each", async () => {
    state.results = { "a-1": { ok: true, carried: 2, lost: 1, missing: 0 }, "a-3": { ok: false, error: "Couldn't get to this screen.", picture: "f".repeat(64) } };
    await startRun(ada, "a");
    await settle();
    expect(state.calls).toEqual(["a-1", "a-2", "a-3"]);
    expect(db.runs[0]).toMatchObject({ status: "done", items: [{ state: "changed", carried: 2, lost: 1 }, { state: "unchanged" }, { state: "failed", note: "Couldn't get to this screen.", picture: "f".repeat(64) }] });
    expect(state.notices).toEqual([{ to: ["ada"], title: "1 screen changed in “a”" }]);
  });
  it("says nothing when nothing changed", async () => {
    await startRun(ada, "a");
    await settle();
    expect(db.runs[0]!.status).toBe("done");
    expect(state.notices).toEqual([]);
  });
  it("leaves screens someone is reviewing, and deleted ones", async () => {
    db.waiting.add("a-1");
    db.gone.add("a-2");
    await startRun(ada, "a");
    await settle();
    expect(state.calls).toEqual(["a-3"]);
    expect(db.runs[0]!.items.map((i) => i.state)).toEqual(["skipped", "skipped", "unchanged"]);
  });
  it("stops when the app signs Carmia out, and carries on past a screen that breaks", async () => {
    state.results = { "a-1": new Error("boom"), "a-2": { ok: false, error: "Console signed Carmia out.", signedOut: true } };
    await startRun(ada, "a");
    await settle();
    expect(db.runs[0]).toMatchObject({ status: "stopped", note: "Console signed Carmia out." });
    expect(db.runs[0]!.items.map((i) => i.state)).toEqual(["failed", "failed", "waiting"]);
    expect(db.runs[0]!.items[0]!.note).not.toContain("boom");
    expect(state.notices).toEqual([]); // the Reconnect notice says it
  });
  it("is one at a time per app; asking again for the same collection gives the run that's going", async () => {
    db.runs.push({ id: "run1", collectionId: "a", trigger: "manual", status: "running", note: "", items: [], startedById: "ada", aliveAt: new Date(), finishedAt: null });
    expect(await startRun(ada, "a")).toBe("run1");
    await expect(startRun(ada, "b")).rejects.toThrow(/already recapturing “a”/);
  });
  it("can be stopped, and is refused to viewers, with the switch off, and without an app", async () => {
    const id = await startRun(ada, "a");
    await cancelRun(ada, id);
    await settle();
    expect(db.runs[0]).toMatchObject({ status: "canceled", note: "Stopped by Ada." });
    expect(state.calls.length).toBeLessThan(3);
    await expect(startRun({ ...(ada as object), role: "VIEWER" } as never, "a")).rejects.toThrow(/Viewers/);
    db.cols[0]!.appConnectionId = null;
    await expect(startRun(ada, "a")).rejects.toThrow(/Choose this collection's app/);
    state.on = false;
    await expect(startRun(ada, "b")).rejects.toThrow(/off/);
  });
});

describe("the scheduler", () => {
  it("starts a collection's run once its week is up, once, for whoever made it and whoever it runs as", async () => {
    const now = new Date();
    await setRunSchedule(ada, "a", "weekly");
    expect(await runTick("org1", new Date(now.getTime() + 6 * DAY))).toBe(0);
    state.results = { "a-1": { ok: true, carried: 0, lost: 0 } };
    const later = new Date(now.getTime() + 7.1 * DAY);
    expect(await runTick("org1", later)).toBe(1);
    await settle();
    expect(db.runs[0]).toMatchObject({ trigger: "schedule", status: "done", startedById: "ada" });
    expect(await runTick("org1", new Date(later.getTime() + 60_000))).toBe(0);
    expect(state.notices).toHaveLength(1);
  });
  it("waits while the app is signed out, unless Carmia can sign in by itself, and while the app is busy", async () => {
    const due = new Date(Date.now() - 8 * DAY);
    Object.assign(db.cols[0]!, { serverSchedule: "weekly", serverScheduledAt: due, appConnection: { name: "Console", status: "expired", credentials: null } });
    expect(await runTick("org1")).toBe(0);
    expect(db.cols[0]!.serverScheduledAt).toEqual(due);
    db.cols[0]!.appConnection!.credentials = Buffer.from("x");
    db.runs.push({ id: "busy", collectionId: "b", trigger: "manual", status: "running", note: "", items: [], startedById: "ada", aliveAt: new Date(), finishedAt: null });
    expect(await runTick("org1")).toBe(0);
    expect(db.cols[0]!.serverScheduledAt).toEqual(due); // tried again next time
    db.runs[0]!.status = "done";
    expect(await runTick("org1")).toBe(1);
  });
  it("acts as an owner when whoever made the collection has left", async () => {
    state.members = state.members.filter((m) => m.userId !== "ada");
    Object.assign(db.cols[0]!, { serverSchedule: "monthly", serverScheduledAt: new Date(Date.now() - 31 * DAY) });
    expect(await runTick("org1")).toBe(1);
    expect(db.runs[0]!.startedById).toBe("olu");
  });
  it("picks up a run whose server went away, where it was, and leaves a live one alone", async () => {
    const items = [{ id: "a-1", state: "unchanged" }, { id: "a-2", state: "waiting" }, { id: "a-3", state: "waiting" }];
    db.runs.push({ id: "lost", collectionId: "a", trigger: "manual", status: "running", note: "", items, startedById: "ada", aliveAt: new Date(Date.now() - 10 * 60_000), finishedAt: null });
    db.runs.push({ id: "live", collectionId: "b", trigger: "manual", status: "running", note: "", items: [{ id: "b-1", state: "waiting" }], startedById: "ada", aliveAt: new Date(), finishedAt: null });
    await runTick("org1");
    await settle();
    expect(state.calls).toEqual(["a-2", "a-3"]);
    expect(db.runs.map((r) => r.status)).toEqual(["done", "running"]);
  });
});
