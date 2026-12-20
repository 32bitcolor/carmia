/**
 * Capture editing: drafts, publishing, restoring and the MCP tools, against an in-memory database and a
 * temporary asset directory (the real storage code, the real engine).
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

process.env.ASSET_DIR = mkdtempSync(join(tmpdir(), "cf-capture-edits-"));
vi.mock("server-only", () => ({}));

/* ------------------------------------------------------------------ an in-memory Prisma for the capture models */

type Row = Record<string, unknown>;
const db = { webCapture: [] as Row[], webCaptureVersion: [] as Row[], webCaptureAsset: [] as Row[], webCaptureCollection: [] as Row[] };
const audits: { action: string; detail?: Record<string, unknown> }[] = [];

const isDbNull = (v: unknown) => !!v && typeof v === "object" && (v as object).constructor?.name === "DbNull";
const matches = (row: Row, where: Row = {}): boolean =>
  Object.entries(where).every(([k, v]) => {
    if (k === "captureId_n") return row.captureId === (v as Row).captureId && row.n === (v as Row).n;
    if (k === "orgId_sha256") return row.sha256 === (v as Row).sha256;
    if (v && typeof v === "object" && "not" in (v as Row)) return row[k] !== (v as Row).not;
    if (v && typeof v === "object" && "in" in (v as Row)) return ((v as Row).in as unknown[]).includes(row[k]);
    return row[k] === v;
  });
const write = (row: Row, data: Row) => {
  for (const [k, v] of Object.entries(data)) row[k] = isDbNull(v) ? null : v;
};
const pick = (row: Row, select?: Row): Row => {
  if (!select) return { ...row };
  const out: Row = {};
  for (const [k, v] of Object.entries(select)) {
    if (k === "createdBy" || k === "collection") out[k] = { name: "Ann", email: "ann@example.com", id: "c1" };
    else if (v) out[k] = row[k];
  }
  return out;
};
function model(name: keyof typeof db) {
  const rows = () => db[name];
  return {
    findUnique: async ({ where, select }: { where: Row; select?: Row }) => {
      const r = rows().find((x) => matches(x, where));
      return r ? pick(r, select) : null;
    },
    findFirst: async ({ where, select }: { where?: Row; select?: Row }) => {
      const r = rows().find((x) => matches(x, where));
      return r ? pick(r, select) : null;
    },
    findMany: async ({ where, orderBy, select }: { where?: Row; orderBy?: Row; select?: Row }) => {
      let list = rows().filter((x) => matches(x, where));
      const [key, dir] = Object.entries(orderBy ?? {})[0] ?? [];
      if (key) list = [...list].sort((a, b) => ((a[key] as number) - (b[key] as number)) * (dir === "desc" ? -1 : 1));
      return list.map((r) => pick(r, select));
    },
    updateMany: async ({ where, data }: { where: Row; data: Row }) => {
      const list = rows().filter((x) => matches(x, where));
      for (const r of list) write(r, data);
      return { count: list.length };
    },
    update: async ({ where, data }: { where: Row; data: Row }) => {
      const r = rows().find((x) => matches(x, where));
      if (!r) throw new Error("not found");
      write(r, data);
      return r;
    },
    create: async ({ data }: { data: Row }) => {
      const r: Row = { id: `${name}-${rows().length + 1}`, createdAt: new Date(), ...data };
      rows().push(r);
      return r;
    },
    upsert: async ({ where, create }: { where: Row; create: Row }) => rows().find((x) => matches(x, where)) ?? (rows().push({ ...create }), create),
  };
}
const fake = {
  webCapture: model("webCapture"),
  webCaptureVersion: model("webCaptureVersion"),
  webCaptureAsset: model("webCaptureAsset"),
  webCaptureCollection: model("webCaptureCollection"),
  $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
    const snapshot = JSON.parse(JSON.stringify({ c: db.webCapture, v: db.webCaptureVersion }));
    try {
      return await fn(fake);
    } catch (e) {
      db.webCapture = snapshot.c;
      db.webCaptureVersion = snapshot.v;
      throw e;
    }
  },
};
vi.mock("./db", () => ({ prisma: fake, rootPrisma: fake }));
vi.mock(import("./org-context"), async (importOriginal) => ({ ...((await importOriginal()) as object), activeOrgId: async () => "org1", withOrg: (_o: string, fn: () => unknown) => fn(), explicitOrgId: () => "org1" }) as never);
vi.mock("./audit", () => ({ audit: async (_u: unknown, action: string, _t: unknown, detail?: Record<string, unknown>) => void audits.push({ action, detail }) }));

const edits = await import("./capture-edits");
const { putHtml, getHtml } = await import("./web-captures");
const { buildMcpServer } = await import("./mcp/server");

const PAGE = `<!DOCTYPE html><html data-cf="1"><head data-cf="2"></head><body data-cf="3"><h1 data-cf="4">Users</h1><p data-cf="5">Signed in as jane@acme.com</p><button data-cf="6">Add user</button></body></html>`;
const user = { id: "u1", name: "Ann", email: "ann@example.com", role: "EDITOR", orgId: "org1" };

async function seed() {
  db.webCapture = [];
  db.webCaptureVersion = [];
  db.webCaptureAsset = [];
  audits.length = 0;
  const { key, bytes } = await putHtml(PAGE);
  db.webCapture.push({ id: "cap1", name: "Users", title: "Users", url: "https://app.test/users", viewport: { width: 1280, height: 800 }, scroll: [], click: null, position: 1, version: 1, collectionId: "col1", draftOps: null, draftBase: null, draftUpdatedAt: null, draftById: null, createdById: "u1" });
  db.webCaptureVersion.push({ id: "v1", captureId: "cap1", n: 1, htmlKey: key, bytes, source: "capture", ops: [], createdById: "u1", createdAt: new Date() });
}
const versionHtml = async (n: number) => getHtml(db.webCaptureVersion.find((v) => v.n === n)!.htmlKey as string);

beforeEach(seed);
afterAll(() => vi.restoreAllMocks());

describe("drafts and versions", () => {
  it("saves a draft, refuses a stale base, publishes a version and clears the draft", async () => {
    const ops = [{ op: "TEXT" as const, id: "4", text: "Members" }];
    const d = await edits.saveDraft(user, "cap1", 1, ops);
    expect(d).toMatchObject({ baseVersion: 1, ops });
    await expect(edits.saveDraft(user, "cap1", 0, ops)).rejects.toMatchObject({ status: 409, data: { current: 1, version: 1 } });
    const r = await edits.publishDraft(user, "cap1");
    expect(r).toEqual({ version: 2, skipped: [], published: true });
    expect(await versionHtml(2)).toContain(`<h1 data-cf="4">Members</h1>`);
    expect(db.webCaptureVersion.find((v) => v.n === 2)).toMatchObject({ source: "edit", ops });
    expect((await edits.getDraft("cap1")).draft).toBeNull();
    // The editor's next autosave on the old base gets 409 with the current version.
    await expect(edits.saveDraft(user, "cap1", 1, ops)).rejects.toMatchObject({ status: 409, data: { version: 2 } });
  });

  it("discards a draft", async () => {
    await edits.saveDraft(user, "cap1", 1, [{ op: "HIDE", id: "6", hidden: true }]);
    expect(await edits.discardDraft("cap1")).toBe(true);
    expect(db.webCapture[0]).toMatchObject({ draftOps: null, draftBase: null });
    expect(await edits.discardDraft("cap1")).toBe(false);
  });

  it("restores a version as a new version, keeping history", async () => {
    await edits.applyAndPublish(user, "cap1", [{ op: "DELETE", id: "6" }]);
    const r = await edits.restoreVersion(user, "cap1", 1);
    expect(r.version).toBe(3);
    expect(await versionHtml(3)).toBe(PAGE);
    expect(db.webCaptureVersion.map((v) => v.source)).toEqual(["capture", "edit", "restore"]);
    await expect(edits.restoreVersion(user, "cap1", 9)).rejects.toMatchObject({ status: 404 });
  });

  it("applies and publishes in one step, reporting skipped ops and keeping an open draft on top", async () => {
    await edits.saveDraft(user, "cap1", 1, [{ op: "HIDE", id: "6", hidden: true }]);
    const r = await edits.applyAndPublish(user, "cap1", [{ op: "REDACT", id: "5" }, { op: "TEXT", id: "nope", text: "x" }], 1);
    expect(r).toMatchObject({ version: 2, draftKept: 1, skipped: [{ index: 1, op: "TEXT", reason: "no element with id nope" }] });
    expect(await versionHtml(2)).not.toContain("jane");
    expect((await edits.getDraft("cap1")).draft).toMatchObject({ baseVersion: 2 });
    const view = await edits.draftHtml("cap1");
    expect(view.html).toContain('data-cf-hidden=""');
    await expect(edits.applyAndPublish(user, "cap1", [{ op: "DELETE", id: "6" }], 1)).rejects.toMatchObject({ status: 409 });
  });

  it("refuses malformed ops with readable errors", () => {
    expect(() => edits.checkOps([{ op: "TEXT", id: "4" }])).toThrow(/ops\[0\]: not a valid TEXT/);
  });
});

/* ------------------------------------------------------------------ MCP */

async function mcp(role = "EDITOR") {
  const server = buildMcpServer({ user: { ...user, role } as never, agent: "Test", tokenId: "t1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean; structuredContent?: Record<string, unknown> };
    const text = r.content.map((c) => c.text ?? "").join("\n");
    return { text, isError: !!r.isError, json: () => JSON.parse(text.slice(text.indexOf("{") >= 0 && (text.indexOf("[") < 0 || text.indexOf("{") < text.indexOf("[")) ? text.indexOf("{") : text.indexOf("["))), structured: r.structuredContent };
  };
  return { client, call };
}

describe("MCP capture editing tools", () => {
  it("lists every editing tool", async () => {
    const { client } = await mcp();
    const names = (await client.listTools()).tools.map((t) => t.name);
    for (const n of ["get_capture_outline", "apply_capture_edits", "resolve_capture_anchor", "save_capture_draft", "get_capture_draft", "discard_capture_draft", "publish_capture_draft", "list_capture_versions", "restore_capture_version", "preview_find_replace", "upload_capture_image", "view_capture"])
      expect(names, n).toContain(n);
  });

  it("outlines, resolves, stages, previews, publishes and restores", async () => {
    const { call } = await mcp();
    const o = await call("get_capture_outline", { capture_id: "cap1" });
    expect(o.text).toContain('#6 button "Add user"');
    expect(o.structured).toMatchObject({ version: 1 });

    const anchor = await call("resolve_capture_anchor", { capture_id: "cap1", intent: "the Add user button" });
    expect(anchor.json().candidates[0].id).toBe("6");

    const staged = await call("save_capture_draft", { capture_id: "cap1", ops: [{ op: "TEXT", id: "6", text: "Invite" }, { op: "HIDE", id: "zzz", hidden: true }], expected_version: 1 });
    expect(staged.isError).toBe(false);
    expect(staged.json()).toMatchObject({ base_version: 1, draft_edits: 2, skipped: [{ index: 1, op: "HIDE" }] });
    expect((await call("get_capture_outline", { capture_id: "cap1", draft: true })).text).toContain('#6 button "Invite"');
    expect((await call("get_capture_outline", { capture_id: "cap1" })).text).toContain("A draft with 2 unpublished edits exists");
    expect((await call("get_capture_draft", { capture_id: "cap1" })).json().draft.ops).toHaveLength(2);

    const preview = await call("preview_find_replace", { capture_id: "cap1", kind: "text", find: "acme" });
    expect(preview.json()).toMatchObject({ total: 1, matches: [{ id: "5", where: "text", match: "acme" }] });

    const pub = await call("publish_capture_draft", { capture_id: "cap1" });
    expect(pub.json()).toMatchObject({ version: 2, published: true });

    const applied = await call("apply_capture_edits", { capture_id: "cap1", ops: [{ op: "FIND_REPLACE", kind: "text", find: "jane@acme.com", replace: "sam@example.com" }], expected_version: 2 });
    expect(applied.json()).toMatchObject({ version: 3, applied: 1 });
    expect(await versionHtml(3)).toContain("sam@example.com");

    const stale = await call("apply_capture_edits", { capture_id: "cap1", ops: [{ op: "DELETE", id: "6" }], expected_version: 2 });
    expect(stale.isError).toBe(true);
    expect(stale.text).toContain("current version: 3");

    const versions = await call("list_capture_versions", { capture_id: "cap1" });
    expect(versions.json().map((v: { version: number }) => v.version)).toEqual([3, 2, 1]);
    const restored = await call("restore_capture_version", { capture_id: "cap1", version: 1 });
    expect(restored.json()).toEqual({ version: 4 });

    expect(audits.map((a) => a.action)).toEqual(["webcapture.draft-saved", "webcapture.edited", "webcapture.edited", "webcapture.restored"]);
  });

  it("rejects ops that don't fit the schema before touching anything", async () => {
    const { call } = await mcp();
    const r = await call("apply_capture_edits", { capture_id: "cap1", ops: [{ op: "BLUR", id: "5", px: 99 }] });
    expect(r.isError).toBe(true);
    expect(db.webCaptureVersion).toHaveLength(1);
  });

  it("keeps viewers to reading", async () => {
    const { call } = await mcp("VIEWER");
    expect((await call("save_capture_draft", { capture_id: "cap1", ops: [{ op: "DELETE", id: "6" }] })).isError).toBe(true);
    expect((await call("get_capture_outline", { capture_id: "cap1" })).isError).toBe(false);
  });

  it("discards a draft", async () => {
    const { call } = await mcp();
    await call("save_capture_draft", { capture_id: "cap1", ops: [{ op: "DELETE", id: "6" }] });
    expect((await call("discard_capture_draft", { capture_id: "cap1" })).json()).toEqual({ discarded: true });
    expect(db.webCapture[0]!.draftBase).toBeNull();
  });

  it("refuses non-https and private image addresses", async () => {
    const { call } = await mcp();
    expect((await call("upload_capture_image", { url: "http://example.com/a.png" })).text).toMatch(/https/);
    expect((await call("upload_capture_image", { url: "https://127.0.0.1/a.png" })).text).toMatch(/public/);
  });
});

describe("image sniffing", () => {
  it("accepts real images only", async () => {
    const { imageMime } = await import("./web-captures");
    expect(imageMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe("image/png");
    expect(imageMime(Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe("image/svg+xml");
    expect(imageMime(Buffer.from("<html><script>alert(1)</script>"))).toBeNull();
  });
});
