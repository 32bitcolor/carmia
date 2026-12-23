/** App connections (server recapture): site checks, who may manage, session health and the Reconnect notice. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.SESSION_SECRET ??= "test-session-secret-0123456789abcdef";

type Conn = Record<string, unknown> & { id: string; status: string; remindedAt: Date | null; session: Uint8Array | null };
const audits: { action: string; detail?: Record<string, unknown> }[] = [];
vi.mock("./audit", () => ({ audit: async (_a: unknown, action: string, _t: unknown, detail?: Record<string, unknown>) => void audits.push({ action, detail }) }));
const state = { conns: [] as Conn[], settings: { serverRecapture: true, serverRecaptureSignIn: false, captureAllowDomains: [] as string[], captureBlockDomains: ["mail.example.com"] } };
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

const { seal, open } = await import("./secrets");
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
  audits.length = 0;
  state.settings.serverRecaptureSignIn = false;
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
    expect(await lib.checkConnection("c1")).toEqual({ status: "connected", note: "", autoSignedIn: false });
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

describe("saved sign-in", () => {
  const owner = { id: "owner", role: "OWNER" } as never;
  const SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";

  it("reads an authenticator secret or its otpauth:// link, and refuses anything else", () => {
    expect(lib.parseTotpSecret("jbsw y3dp-ehpk 3pxp jbswy3dpehpk3pxp")).toBe(SECRET);
    expect(lib.parseTotpSecret(`otpauth://totp/Acme:me@acme.test?secret=${SECRET}&issuer=Acme`)).toBe(SECRET);
    expect(() => lib.parseTotpSecret("123456")).toThrow(/authenticator secret/);
    expect(() => lib.parseTotpSecret(`otpauth://hotp/x?secret=${SECRET}`)).toThrow(/time-based/);
    expect(() => lib.parseTotpSecret(`otpauth://totp/x?secret=${SECRET}&digits=8`)).toThrow(/6-digit/);
  });

  it("is refused unless the owner allows saved sign-ins, and only for whoever manages the connection", async () => {
    await expect(lib.saveCredentials(owner, "c1", { username: "u", password: "p", totp: "" })).rejects.toThrow(/off for this organization/);
    state.settings.serverRecaptureSignIn = true;
    await expect(lib.saveCredentials({ id: "someone", role: "EDITOR" } as never, "c1", { username: "u", password: "p", totp: "" })).rejects.toThrow(/Only an owner/);
  });

  it("is sealed, blank fields keep saved values, and the audit records what changed but never the values", async () => {
    state.settings.serverRecaptureSignIn = true;
    await lib.saveCredentials(owner, "c1", { username: "cap@acme.test", password: "s3cret-pass", totp: SECRET });
    const c = state.conns[0]!;
    expect(Buffer.from(c.credentials as Uint8Array).toString("latin1")).not.toContain("s3cret-pass");
    await lib.saveCredentials(owner, "c1", { username: "", password: "", totp: "" });
    expect(open(c.credentials as Uint8Array)).toEqual({ username: "cap@acme.test", password: "s3cret-pass", totp: SECRET });
    await lib.saveCredentials(owner, "c1", { username: "", password: "", totp: "-" });
    expect(open<{ totp: string }>(c.credentials as Uint8Array)!.totp).toBe("");
    expect(JSON.stringify(audits)).not.toMatch(/s3cret-pass|JBSWY3DP|cap@acme/);
    await lib.removeCredentials(owner, "c1");
    expect(c.credentials).toBeNull();
  });

  it("a check signs in by itself when allowed (audited), and never sends the sign-in when not", async () => {
    state.settings.serverRecaptureSignIn = true;
    await lib.saveCredentials(owner, "c1", { username: "cap@acme.test", password: "s3cret-pass", totp: SECRET });
    let sent: Record<string, unknown> = {};
    renderer = (_p, body) => ((sent = body), { signedIn: true, autoSignedIn: true, url: "https://console.example.com/home", title: "", session: { cookies: [{ name: "sid", value: "new" }], origins: [] } });
    state.conns[0]!.status = "expired";
    expect(await lib.checkConnection("c1")).toEqual({ status: "connected", note: "", autoSignedIn: true });
    expect(sent.credentials).toEqual({ username: "cap@acme.test", password: "s3cret-pass", totp: SECRET });
    expect(state.conns[0]!.autoSignedInAt).toBeInstanceOf(Date);
    expect(audits.at(-1)?.action).toBe("connection.auto-signed-in");

    state.settings.serverRecaptureSignIn = false;
    renderer = (_p, body) => ((sent = body), { signedIn: false, url: "https://console.example.com/login", title: "", session: null });
    await lib.checkConnection("c1");
    expect(sent.credentials).toBeUndefined();
  });

  it("a failed automatic sign-in says why", async () => {
    state.settings.serverRecaptureSignIn = true;
    await lib.saveCredentials(owner, "c1", { username: "cap@acme.test", password: "wrong", totp: "" });
    renderer = () => ({ signedIn: false, autoSignedIn: false, signInNote: "email, password, the password screen came back (was it accepted?)", url: "https://console.example.com/login", title: "", session: null });
    const r = await lib.checkConnection("c1");
    expect(r.status).toBe("expired");
    expect(r.note).toMatch(/saved sign-in didn't work \(email, password, the password screen came back/);
  });

  const SESSION = { cookies: [{ name: "sid", value: "fresh" }], origins: [] };
  const u = (id: string, role = "EDITOR") => ({ id, role, orgId: "org1" }) as never;

  it("someone else can't build on a saved password: blank fields keep values only for whoever saved them", async () => {
    state.settings.serverRecaptureSignIn = true;
    await lib.saveCredentials(owner, "c1", { username: "cap@acme.test", password: "s3cret-pass", totp: SECRET });
    await expect(lib.saveCredentials(u("maker"), "c1", { username: "mine", password: "", totp: "" })).rejects.toThrow(/Enter the password/);
    expect(state.conns[0]!.credentialsById).toBe("owner");
  });

  it("the live view opens with the session and sign-in only for the person they belong to", async () => {
    state.settings.serverRecaptureSignIn = true;
    await lib.saveCredentials(owner, "c1", { username: "cap@acme.test", password: "s3cret-pass", totp: "" });
    Object.assign(state.conns[0]!, { connectedById: "owner" });
    let sent: Record<string, unknown> = {};
    renderer = (path, body) => (path === "/live/start" ? ((sent = body), { signedIn: !!body.session || !!body.credentials, autoSignedIn: false, signInNote: "", session: null }) : {});
    // The connection's maker may manage it, but not act as the owner's account.
    const other = await lib.startLive(u("maker"), "c1");
    expect([sent.session, sent.credentials]).toEqual([undefined, undefined]);
    expect(other).toMatchObject({ signedIn: false, note: expect.stringMatching(/Someone else's account/) });
    const mine = await lib.startLive(u("owner", "OWNER"), "c1");
    expect(sent.session).toBeTruthy();
    expect(sent.credentials).toMatchObject({ username: "cap@acme.test" });
    expect(mine).toMatchObject({ signedIn: true, note: "" });
    expect(JSON.stringify(mine)).not.toContain("s3cret-pass");
    // "Use a different account" sends neither.
    await lib.startLive(u("owner", "OWNER"), "c1", true);
    expect([sent.session, sent.credentials]).toEqual([undefined, undefined]);
  });

  it("opening the live view with the saved sign-in keeps the session, as whoever saved it", async () => {
    state.settings.serverRecaptureSignIn = true;
    await lib.saveCredentials(owner, "c1", { username: "cap@acme.test", password: "p", totp: "" });
    Object.assign(state.conns[0]!, { status: "expired", session: null, connectedById: null });
    renderer = (path) => (path === "/live/start" ? { signedIn: true, autoSignedIn: true, signInNote: "", session: SESSION } : {});
    expect(await lib.startLive(u("owner", "OWNER"), "c1")).toMatchObject({ signedIn: true, autoSignedIn: true });
    expect(state.conns[0]).toMatchObject({ status: "connected", connectedById: "owner" });
    expect(open(state.conns[0]!.session)).toEqual(SESSION);
    expect(audits.at(-1)?.action).toBe("connection.auto-signed-in");
  });

  it("after a failure, nothing automatic tries it again until Check now or a new save", async () => {
    state.settings.serverRecaptureSignIn = true;
    await lib.saveCredentials(owner, "c1", { username: "cap@acme.test", password: "wrong", totp: "" });
    const sent: unknown[] = [];
    renderer = (path, body) => (/start|check/.test(path) && sent.push(body.credentials), { signedIn: false, signInNote: "email, password, the password wasn't accepted", url: "https://console.example.com/login", title: "", session: null });
    await lib.checkConnection("c1");
    await lib.checkConnection("c1", new Date(), false); // a recapture
    expect((await lib.startLive(u("owner", "OWNER"), "c1")).note).toMatch(/wasn't tried again/);
    expect(sent.map(Boolean)).toEqual([true, false, false]);
    await lib.checkConnection("c1"); // Check now
    expect(sent.map(Boolean)).toEqual([true, false, false, true]);
    await lib.saveCredentials(owner, "c1", { username: "", password: "right", totp: "" });
    expect(state.conns[0]!.signInFailedAt).toBeNull();
  });

  it("checks of one connection run one at a time (two sign-ins would use the same code)", async () => {
    let running = 0;
    let most = 0;
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", async () => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, 20));
      running--;
      return new Response(JSON.stringify({ signedIn: true, url: "", title: "", session: SESSION }));
    });
    await Promise.all([lib.checkConnection("c1"), lib.checkConnection("c1"), lib.checkConnection("c1")]);
    vi.stubGlobal("fetch", real);
    expect(most).toBe(1);
  });
});
