/** App connections (server recapture): site checks, who may manage, session health and the Reconnect notice. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.SESSION_SECRET ??= "test-session-secret-0123456789abcdef";

type Conn = Record<string, unknown> & { id: string; status: string; remindedAt: Date | null; session: Uint8Array | null };
const state = { conns: [] as Conn[], settings: { serverRecapture: true, captureAllowDomains: [] as string[], captureBlockDomains: ["mail.example.com"] } };
const notices: { to: string[]; title: string; href?: string }[] = [];
let renderer: (path: string, body: Record<string, unknown>) => unknown = () => ({});

vi.mock("./org-context", async (importOriginal) => ({ ...((await importOriginal()) as object), activeOrgId: async () => "org1" }) as never);
vi.mock("./db", () => ({
  prisma: {
    orgSettings: { findUnique: async () => state.settings },
    appConnection: {
      findUnique: async ({ where }: { where: { id: string } }) => state.conns.find((c) => c.id === where.id) ?? null,
      findMany: async () => state.conns.filter((c) => c.status === "connected").map((c) => ({ id: c.id })),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => Object.assign(state.conns.find((c) => c.id === where.id)!, data),
      updateMany: async ({ where, data }: { where: { id: string; remindedAt: null }; data: Record<string, unknown> }) => {
        const c = state.conns.find((x) => x.id === where.id && x.remindedAt === null);
        if (!c) return { count: 0 };
        Object.assign(c, data);
        return { count: 1 };
      },
    },
  },
}));
vi.mock("./notify", () => ({
  notify: async (to: Iterable<string>, n: { title: string; href?: string }) => void notices.push({ to: [...to], title: n.title, href: n.href }),
  ownerIds: async () => ["owner"],
}));
vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
  const path = new URL(url).pathname;
  return new Response(JSON.stringify(renderer(path, JSON.parse(init.body))), { status: 200 });
});

const { seal, open } = await import("./capture");
const lib = await import("./app-connections");

const conn = (extra: Partial<Conn> = {}): Conn => ({
  id: "c1",
  name: "Admin portal",
  startUrl: "https://console.example.com/home",
  allowedHosts: ["console.example.com"],
  viewportWidth: 1280,
  viewportHeight: 800,
  status: "connected",
  session: seal({ cookies: [{ name: "sid", value: "old" }], origins: [] }),
  remindedAt: null,
  createdById: "maker",
  connectedById: "signer",
  ...extra,
});

beforeEach(() => {
  notices.length = 0;
  state.conns = [conn()];
  state.settings.serverRecapture = true;
  delete process.env.SERVER_RECAPTURE;
});

describe("vetConnection", () => {
  it("needs https and fills the hosts from the start page", async () => {
    await expect(lib.vetConnection("http://console.example.com", "")).rejects.toThrow(/https/);
    await expect(lib.vetConnection("not a url", "")).rejects.toThrow(/full address/);
    expect(await lib.vetConnection("https://Console.Example.com/x", "")).toEqual({ startUrl: "https://console.example.com/x", allowedHosts: ["console.example.com"] });
    expect((await lib.vetConnection("https://a.example.com", "https://b.example.com/x, *.example.org")).allowedHosts).toEqual(["b.example.com", "example.org"]);
  });
  it("applies the organization's capture sites rules", async () => {
    await expect(lib.vetConnection("https://mail.example.com/", "")).rejects.toThrow(/mail\.example\.com/);
    state.settings.captureAllowDomains = ["example.com"];
    await expect(lib.vetConnection("https://app.other.com/", "")).rejects.toThrow(/app\.other\.com/);
    expect((await lib.vetConnection("https://app.example.com/", "")).allowedHosts).toEqual(["app.example.com"]);
    state.settings.captureAllowDomains = [];
  });
});

describe("switches and permissions", () => {
  it("is on only when the organization turned it on and the operator didn't turn it off", async () => {
    expect(await lib.serverRecaptureOn()).toBe(true);
    process.env.SERVER_RECAPTURE = "off";
    expect(await lib.serverRecaptureOn()).toBe(false);
    delete process.env.SERVER_RECAPTURE;
    state.settings.serverRecapture = false;
    expect(await lib.serverRecaptureOn()).toBe(false);
  });
  it("lets owners and the editor who added it manage a connection", () => {
    expect(lib.mayManage({ id: "x", role: "OWNER" }, { createdById: "maker" })).toBe(true);
    expect(lib.mayManage({ id: "maker", role: "EDITOR" }, { createdById: "maker" })).toBe(true);
    expect(lib.mayManage({ id: "x", role: "EDITOR" }, { createdById: "maker" })).toBe(false);
    expect(lib.mayManage({ id: "maker", role: "VIEWER" }, { createdById: "maker" })).toBe(false);
  });
});

describe("checkConnection", () => {
  it("keeps a signed-in session and saves the refreshed one", async () => {
    renderer = (path, body) => {
      expect(path).toBe("/session/check");
      expect(body.session).toEqual({ cookies: [{ name: "sid", value: "old" }], origins: [] });
      return { signedIn: true, url: "https://console.example.com/home", title: "Home", session: { cookies: [{ name: "sid", value: "new" }], origins: [] } };
    };
    expect(await lib.checkConnection("c1")).toEqual({ status: "connected", note: "" });
    expect(open<{ cookies: { value: string }[] }>(state.conns[0]!.session)?.cookies[0]!.value).toBe("new");
    expect(notices).toEqual([]);
  });

  it("marks a signed-out session and sends one Reconnect notice", async () => {
    renderer = () => ({ signedIn: false, url: "https://login.example.com/sign-in?next=x", title: "Sign in", session: null });
    const r = await lib.checkConnection("c1");
    expect(r.status).toBe("expired");
    expect(r.note).toContain("login.example.com/sign-in");
    expect(notices).toHaveLength(1);
    expect(notices[0]!).toMatchObject({ title: "Reconnect to Admin portal", href: "/captures/connections/c1?connect=1" });
    expect(new Set(notices[0]!.to)).toEqual(new Set(["maker", "signer", "owner"]));
    await lib.checkConnection("c1");
    expect(notices).toHaveLength(1);
    // The old session isn't thrown away (a reconnect replaces it).
    expect(state.conns[0]!.session).not.toBeNull();
  });

  it("keeps the status when the check itself fails", async () => {
    vi.stubGlobal("fetch", async () => new Response("renderer down", { status: 500 }));
    const r = await lib.checkConnection("c1");
    expect(r.status).toBe("connected");
    expect(r.note).toMatch(/Couldn't check/);
    expect(notices).toEqual([]);
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => new Response(JSON.stringify(renderer(new URL(url).pathname, JSON.parse(init.body))), { status: 200 }));
  });

  it("the daily tick checks signed-in connections only, and nothing with the switch off", async () => {
    state.conns.push(conn({ id: "c2", status: "new", session: null }));
    let checks = 0;
    renderer = () => (checks++, { signedIn: true, url: "https://console.example.com/home", title: "", session: null });
    expect(await lib.connectionHealthTick()).toBe(1);
    expect(checks).toBe(1);
    state.settings.serverRecapture = false;
    expect(await lib.connectionHealthTick()).toBe(0);
  });
});

describe("connectionState", () => {
  it("names each state", () => {
    expect(lib.connectionState({ status: "connected" }).label).toBe("Signed in");
    expect(lib.connectionState({ status: "expired" }).label).toBe("Signed out");
    expect(lib.connectionState({ status: "new" }).label).toBe("Not signed in yet");
  });
});
