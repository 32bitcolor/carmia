/** Recapturing a screen from the server: refusals, a signed-out app, and a recapture with its files. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.SESSION_SECRET ??= "test-session-secret-0123456789abcdef";

const state = {
  on: true,
  cap: null as Record<string, unknown> | null,
  screens: [] as Record<string, unknown>[],
  html: {} as Record<string, string>,
  conn: {} as Record<string, unknown>,
  assets: [] as { sha256: string; mime: string }[],
  files: new Map<string, Buffer>(),
  updates: [] as Record<string, unknown>[],
  reminded: 0,
  recapture: null as { u: Record<string, unknown>; page: string } | null,
  renderer: {} as Record<string, unknown>,
  sent: null as Record<string, unknown> | null,
  col: null as Record<string, unknown> | null,
  added: [] as { col: string; name: string; html: string }[],
  signInAllowed: false,
  signInWorks: false,
  checks: 0,
  afterSignIn: {} as Record<string, unknown>,
};

vi.mock("./org-context", async (importOriginal) => ({ ...((await importOriginal()) as object), activeOrgId: async () => "org1" }) as never);
vi.mock("./app-connections", () => ({
  serverRecaptureOn: async () => state.on,
  savedSignInAllowed: async () => state.signInAllowed,
  // A saved sign-in signs in by itself: the connection gets a fresh session.
  checkConnection: async () => {
    state.checks++;
    if (!state.signInWorks) return { status: "expired", note: "" };
    state.conn.status = "connected";
    state.conn.session = seal({ cookies: [{ name: "sid", value: "auto" }], origins: [] });
    state.renderer = state.afterSignIn;
    return { status: "connected", note: "" };
  },
  mayManage: (u: { id: string; role: string }, c: { createdById: string }) => u.role === "OWNER" || (u.role !== "VIEWER" && c.createdById === u.id),
  renderLive: async () => ({ connectionId: "conn1", rendered: state.renderer }),
  remindReconnect: async () => void state.reminded++,
  ConnectionError: class extends Error {},
}));
vi.mock("./audit", () => ({ audit: async () => {} }));
vi.mock("./db", () => ({
  prisma: {
    webCapture: { findUnique: async ({ where }: { where: { id: string } }) => state.screens.find((s) => s.id === where.id) ?? state.cap, findMany: async () => state.screens, update: async ({ data }: { data: Record<string, unknown> }) => void Object.assign(state.cap!, data) },
    appConnection: {
      update: async ({ data }: { data: Record<string, unknown> }) => void state.updates.push(data),
      findUnique: async () => state.conn,
    },
    webCaptureCollection: { findUnique: async () => state.col, update: async ({ data }: { data: Record<string, unknown> }) => void Object.assign(state.col!, data) },
    webCaptureAsset: { upsert: async ({ create }: { create: { sha256: string; mime: string } }) => void state.assets.push(create) },
    orgSettings: { findUnique: async () => ({ captureAllowDomains: [], captureBlockDomains: [] }) },
  },
}));
vi.mock("./web-captures", () => ({
  capturePolicy: async () => ({ allow: [], block: [] }),
  getHtml: async (k: string) => state.html[k] ?? '<html data-cf="1"><body data-cf="2"></body></html>',
  putAssetFile: async (sha: string, data: Buffer) => void state.files.set(sha, data),
}));
vi.mock("./capture-upload", () => ({
  uploadPage: async (u: { rawHtml: string }) => u.rawHtml,
  addCapture: async (_u: string, col: { id: string }, _p: unknown, html: string, name: string) => (state.added.push({ col: col.id, name, html }), { id: "new1", position: 1, count: 1 }),
}));
vi.mock("./capture-recapture", () => ({
  createRecapture: async (_u: unknown, _id: string, u: Record<string, unknown>, page: string) => ((state.recapture = { u, page }), { ops: [1, 2], lost: [{}], total: 3 }),
  recaptureSummary: () => ({ edits: { total: 3, carried: 2, lost: [{}] } }),
}));
vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
  state.sent = JSON.parse(init.body);
  return new Response(JSON.stringify(state.renderer), { status: 200 });
});

const { seal } = await import("./secrets");
const { captureFromServer, captureLive, recaptureFromServer } = await import("./server-recapture");
const user = { id: "u1", name: "Ed", email: "ed@x", role: "EDITOR", orgId: "org1" } as never;

beforeEach(() => {
  state.on = true;
  state.conn = { id: "conn1", name: "Admin portal", status: "connected", session: seal({ cookies: [{ name: "sid" }], origins: [] }), allowedHosts: ["app.example.com"], viewportWidth: 1280, viewportHeight: 800 };
  state.cap = {
    id: "cap1",
    url: "https://app.example.com/users",
    kind: "web",
    viewport: { width: 1440, height: 900 },
    scroll: [{ cf: "1", x: 0, y: 300 }, { cf: "9", x: 0, y: 50 }],
    version: 1,
    collectionId: "col1",
    versions: [{ n: 1, source: "capture", htmlKey: "k1", baseKey: null, ops: null }],
    collection: { appConnection: state.conn },
  };
  state.screens = [];
  state.html = {};
  state.assets = [];
  state.files.clear();
  state.updates = [];
  state.reminded = 0;
  state.recapture = null;
  state.signInAllowed = false;
  state.signInWorks = false;
  state.checks = 0;
  state.added = [];
  state.col = { id: "col1", name: "Screens", viewportWidth: 0, viewportHeight: 0, appConnectionId: null };
});

describe("recaptureFromServer", () => {
  it("refuses with the switch off, for viewers, screenshots and collections without an app", async () => {
    state.on = false;
    expect(await recaptureFromServer(user, "cap1")).toMatchObject({ ok: false, error: expect.stringMatching(/off/) });
    state.on = true;
    expect(await recaptureFromServer({ ...(user as object), role: "VIEWER" } as never, "cap1")).toMatchObject({ ok: false });
    state.cap!.kind = "image";
    expect(await recaptureFromServer(user, "cap1")).toMatchObject({ ok: false, error: expect.stringMatching(/Screenshots/) });
    state.cap!.kind = "web";
    state.cap!.collection = { appConnection: null };
    expect(await recaptureFromServer(user, "cap1")).toMatchObject({ ok: false, error: expect.stringMatching(/Choose this collection's app/) });
  });

  it("asks to reconnect when the connection is signed out, without calling the browser", async () => {
    state.conn.status = "expired";
    state.sent = null;
    expect(await recaptureFromServer(user, "cap1")).toMatchObject({ ok: false, signedOut: true, connectionId: "conn1" });
    expect(state.sent).toBeNull();
  });

  it("marks the connection signed out, and sends one Reconnect notice, when the app shows a sign-in page", async () => {
    state.renderer = { signedIn: false, url: "https://login.example.com/sso?x=1" };
    const r = await recaptureFromServer(user, "cap1");
    expect(r).toMatchObject({ ok: false, signedOut: true });
    expect(state.updates[0]).toMatchObject({ status: "expired", checkNote: expect.stringContaining("login.example.com/sso") });
    expect(state.reminded).toBe(1);
    expect(state.recapture).toBeNull();
  });

  it("with a saved sign-in, signs in again by itself and recaptures (and says so when it can't)", async () => {
    state.conn.credentials = Buffer.from("sealed");
    state.signInAllowed = true;
    state.signInWorks = true;
    state.renderer = { signedIn: false, url: "https://app.example.com/login" };
    state.afterSignIn = { signedIn: true, url: "https://app.example.com/users", title: "Users", viewport: { width: 1440, height: 900 }, html: '<html data-cf="1"><body data-cf="2"></body></html>', scroll: [], files: [], missing: 0, session: { cookies: [], origins: [] } };
    expect(await recaptureFromServer(user, "cap1")).toMatchObject({ ok: true });
    expect(state.checks).toBe(1);
    expect(state.reminded).toBe(0);

    // Not allowed (the owner switched it off): the saved sign-in is never used.
    state.signInAllowed = false;
    state.checks = 0;
    state.conn.status = "connected";
    state.renderer = { signedIn: false, url: "https://app.example.com/login" };
    expect(await recaptureFromServer(user, "cap1")).toMatchObject({ ok: false, signedOut: true });
    expect(state.checks).toBe(0);

    // Allowed, but the sign-in doesn't work: stops with Reconnect, after one try.
    state.signInAllowed = true;
    state.signInWorks = false;
    state.conn.status = "connected";
    expect(await recaptureFromServer(user, "cap1")).toMatchObject({ ok: false, signedOut: true, error: expect.stringMatching(/saved sign-in didn't work/) });
    expect(state.checks).toBe(1);
  });

  it("stores the files, refers to them by hash, and puts the screen in recapture review", async () => {
    const png = Buffer.from("fake png bytes");
    state.renderer = {
      signedIn: true,
      url: "https://app.example.com/users",
      title: "Users",
      viewport: { width: 1440, height: 900, dpr: 1 },
      html: '<html data-cf="1"><body data-cf="2"><img data-cf="3" src="https://cdn.example.com/a.png"></body></html>',
      scroll: [],
      files: [{ url: "https://cdn.example.com/a.png", mime: "image/png", data: png.toString("base64") }],
      missing: 1,
      session: { cookies: [{ name: "sid", value: "fresh" }], origins: [] },
    };
    const r = await recaptureFromServer(user, "cap1");
    expect(r).toEqual({ ok: true, id: "cap1", carried: 2, lost: 1, total: 3, missing: 1, compareUrl: "/captures/col1/cap1/recapture" });
    // The screen's own size and page scroll (recorded on <html>, cf 1) are what the browser is asked for.
    expect(state.sent).toMatchObject({ url: "https://app.example.com/users", viewport: { width: 1440, height: 900 }, scroll: { cf: "1", y: 300 }, allowedHosts: ["app.example.com"] });
    const sha = [...state.files.keys()][0]!;
    expect(state.files.get(sha)).toEqual(png);
    expect(state.assets).toEqual([{ sha256: sha, mime: "image/png", bytes: png.length }]);
    expect(state.recapture!.page).toContain(`src="cf-asset:${sha}"`);
    expect(state.recapture!.u).toMatchObject({ kind: "web", click: null, title: "Users" });
    // The refreshed session is saved.
    expect(state.updates.some((u) => u.session)).toBe(true);
  });
});

describe("screens reached by clicking", () => {
  const list = '<html data-cf="1"><body data-cf="2"><button data-cf="7" aria-haspopup="menu">Actions</button></body></html>';
  const menu = '<html data-cf="1"><body data-cf="2"><button data-cf="7">Actions</button><div data-cf="8" role="menu">Details</div></body></html>';
  const shot = { signedIn: true, url: "https://app.example.com/users", title: "Users", viewport: { width: 1440, height: 900, dpr: 1 }, scroll: [], files: [], missing: 0, session: { cookies: [], origins: [] } };
  beforeEach(() => {
    state.html = { list, menu };
    state.cap!.versions = [{ n: 1, source: "capture", htmlKey: "menu", baseKey: null, ops: null }];
    const at = Date.now();
    state.screens = [
      { id: "cap0", url: "https://app.example.com/users", click: { cf: "7", x: 1, y: 1 }, createdAt: new Date(at), createdById: "u1", version: 1, versions: [{ n: 1, source: "capture", htmlKey: "list", baseKey: null, ops: null }] },
      { ...state.cap, click: null, createdAt: new Date(at + 1000), createdById: "u1" },
    ];
  });
  it("sends what to click, found on the screen before, and the words to expect", async () => {
    state.renderer = { ...shot, html: menu.replace("Details", "Edit") };
    expect(await recaptureFromServer(user, "cap1")).toMatchObject({ ok: true });
    expect(state.sent!.clicks).toMatchObject([{ tag: "button", own: "Actions" }]);
    expect(state.sent!.expect).toEqual(["actions", "details"]);
  });
  it("says where the way there stopped, and keeps the picture", async () => {
    state.renderer = { signedIn: true, stopped: { step: 0, why: "It isn't on the page any more.", label: "", picture: Buffer.from("jpeg").toString("base64") } };
    const r = await recaptureFromServer(user, "cap1");
    expect(r).toMatchObject({ ok: false, error: "Couldn't get to this screen. It isn't on the page any more. Recapture it in Chrome.", picture: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(state.assets[0]).toMatchObject({ mime: "image/jpeg" });
    expect(state.recapture).toBeNull();
  });
  it("in a run, a screen that hasn't changed isn't put up for review", async () => {
    // Taken again: other numbers and a made-up class, the same screen.
    state.renderer = { ...shot, html: menu.replace(/data-cf="(\d)"/g, 'data-cf="4$1"').replace("<div ", '<div class="css-1x2y3z" id="r9" ') };
    expect(await recaptureFromServer(user, "cap1", { skipSame: true })).toMatchObject({ ok: true, unchanged: true });
    expect(state.recapture).toBeNull();
    expect(state.cap!.checkedAt).toBeInstanceOf(Date);
    state.renderer = { ...shot, html: menu.replace("Details", "Details…") };
    expect(await recaptureFromServer(user, "cap1", { skipSame: true })).toMatchObject({ ok: true, carried: 2 });
    expect(state.recapture).not.toBeNull();
  });
});

describe("capturing new screens", () => {
  const png = Buffer.from("fake png bytes");
  const shown = { signedIn: true, url: "https://app.example.com/users", title: "Users", viewport: { width: 1280, height: 800, dpr: 1 }, html: '<html data-cf="1"><body data-cf="2"><img src="https://cdn.example.com/a.png"></body></html>', scroll: [], files: [{ url: "https://cdn.example.com/a.png", mime: "image/png", data: png.toString("base64") }], missing: 0, session: { cookies: [], origins: [] } };
  const as = (id: string, role = "EDITOR") => ({ id, role, name: id, orgId: "org1" }) as never;
  const url = "https://app.example.com/users";

  it("by address: opens it with the session, stores it, and ties the collection to the app", async () => {
    state.renderer = shown;
    state.conn.createdById = "u1";
    expect(await captureFromServer(user, "conn1", url, { collectionId: "col1", name: "People" })).toMatchObject({ ok: true, id: "new1", name: "People", url: "/captures/col1/new1" });
    expect(state.sent).toMatchObject({ url, viewport: { width: 1280, height: 800 }, scroll: null });
    expect(state.added[0]!.html).toMatch(/cf-asset:[0-9a-f]{64}/);
    expect(state.col!.appConnectionId).toBe("conn1");
  });

  it("only for people trusted with the account: whoever manages the connection or signed it in", async () => {
    state.renderer = shown;
    Object.assign(state.conn, { createdById: "maker", connectedById: "signer" });
    for (const [who, ok] of [[as("other"), false], [as("maker", "VIEWER"), false], [as("maker"), true], [as("signer"), true], [as("boss", "OWNER"), true]] as const)
      expect((await captureFromServer(who, "conn1", url, { collectionId: "col1" })).ok).toBe(ok);
  });

  it("refuses a collection that uses another app, and captures nothing", async () => {
    state.conn.createdById = "u1";
    state.renderer = shown;
    state.col!.appConnectionId = "conn2";
    expect(await captureFromServer(user, "conn1", url, { collectionId: "col1" })).toMatchObject({ ok: false, error: expect.stringMatching(/another app connection/) });
    expect(await captureLive(user, "live1", { collectionId: "col1" })).toMatchObject({ ok: false });
    expect(state.added).toEqual([]);
  });

  it("from the live view: saves what it shows, but never a sign-in page", async () => {
    state.renderer = shown;
    expect(await captureLive(user, "live1", { collectionId: "col1" })).toMatchObject({ ok: true, name: "Users" });
    state.renderer = { signedIn: false, url: "https://app.example.com/login" };
    expect(await captureLive(user, "live1", { collectionId: "col1" })).toMatchObject({ ok: false, error: expect.stringMatching(/sign-in page/) });
    expect(state.added).toHaveLength(1);
  });
});
