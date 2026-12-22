/** Recapturing a screen from the server: refusals, a signed-out app, and a recapture with its files. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.SESSION_SECRET ??= "test-session-secret-0123456789abcdef";

const state = {
  on: true,
  cap: null as Record<string, unknown> | null,
  conn: {} as Record<string, unknown>,
  assets: [] as { sha256: string; mime: string }[],
  files: new Map<string, Buffer>(),
  updates: [] as Record<string, unknown>[],
  reminded: 0,
  recapture: null as { u: Record<string, unknown>; page: string } | null,
  renderer: {} as Record<string, unknown>,
  sent: null as Record<string, unknown> | null,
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
  remindReconnect: async () => void state.reminded++,
  ConnectionError: class extends Error {},
}));
vi.mock("./audit", () => ({ audit: async () => {} }));
vi.mock("./db", () => ({
  prisma: {
    webCapture: { findUnique: async () => state.cap },
    appConnection: {
      update: async ({ data }: { data: Record<string, unknown> }) => void state.updates.push(data),
      findUnique: async () => ({ session: state.conn.session }),
    },
    webCaptureAsset: { upsert: async ({ create }: { create: { sha256: string; mime: string } }) => void state.assets.push(create) },
    orgSettings: { findUnique: async () => ({ captureAllowDomains: [], captureBlockDomains: [] }) },
  },
}));
vi.mock("./web-captures", () => ({
  capturePolicy: async () => ({ allow: [], block: [] }),
  getHtml: async () => '<html data-cf="1"><body data-cf="2"></body></html>',
  putAssetFile: async (sha: string, data: Buffer) => void state.files.set(sha, data),
}));
vi.mock("./capture-upload", () => ({ uploadPage: async (u: { rawHtml: string }) => u.rawHtml }));
vi.mock("./capture-recapture", () => ({
  createRecapture: async (_u: unknown, _id: string, u: Record<string, unknown>, page: string) => ((state.recapture = { u, page }), { ops: [1, 2], lost: [{}], total: 3 }),
  recaptureSummary: () => ({ edits: { total: 3, carried: 2, lost: [{}] } }),
}));
vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
  state.sent = JSON.parse(init.body);
  return new Response(JSON.stringify(state.renderer), { status: 200 });
});

const { seal } = await import("./capture");
const { recaptureFromServer } = await import("./server-recapture");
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
  state.assets = [];
  state.files.clear();
  state.updates = [];
  state.reminded = 0;
  state.recapture = null;
  state.signInAllowed = false;
  state.signInWorks = false;
  state.checks = 0;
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
