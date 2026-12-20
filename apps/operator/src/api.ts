/**
 * The operator app's only connection to Carmia: the studio's internal organizations API
 * (apps/studio/src/app/api/internal/orgs), called with INTERNAL_SECRET. No database access.
 */

export interface Owner {
  id: string;
  name: string;
  email: string;
  setupPending: boolean;
  disabled: boolean;
}

export interface Org {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "SUSPENDED";
  suspendedAt: string | null;
  suspendedReason: string | null;
  createdAt: string;
  members: number;
  courses: number;
  owners: Owner[];
}

export interface OwnerResult {
  org: Org;
  owner: { id: string; name: string; email: string; existingAccount: boolean };
  setupLink: string | null;
  signInLink: string;
  emailed: boolean;
}

/** An answer from the studio the operator can act on (its message is shown as is). */
export class StudioError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export class StudioClient {
  private base: string;
  private secret: string;
  private fetch: Fetch;
  constructor(opts: { baseUrl: string; secret: string; fetch?: Fetch }) {
    if (!/^https?:\/\//.test(opts.baseUrl)) throw new Error("STUDIO_INTERNAL_URL must be an http(s) URL.");
    if (opts.secret.length < 32) throw new Error("INTERNAL_SECRET must be at least 32 characters (the same value as the studio's).");
    this.base = opts.baseUrl.replace(/\/+$/, "");
    this.secret = opts.secret;
    this.fetch = opts.fetch ?? ((input, init) => fetch(input, init));
  }

  private async call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await this.fetch(`${this.base}/api/internal/orgs${path}`, {
        method,
        headers: { authorization: `Bearer ${this.secret}`, accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new StudioError("Couldn't reach Carmia. Check that the studio is running and STUDIO_INTERNAL_URL points at it.", 502);
    }
    const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    // The internal API's answer to a wrong secret is a bare "Not found." (an unknown organization is "No such organization.").
    if (res.status === 404 && data?.error === "Not found.") throw new StudioError("Carmia refused the operator app. Check that INTERNAL_SECRET matches the studio's.", 502);
    if (!res.ok || !data) throw new StudioError(data?.error || `Carmia answered ${res.status}.`, res.status);
    return data;
  }

  async list(): Promise<Org[]> {
    return (await this.call<{ orgs: Org[] }>("GET", "")).orgs;
  }
  async get(id: string): Promise<Org> {
    return (await this.call<{ org: Org }>("GET", `/${encodeURIComponent(id)}`)).org;
  }
  create(input: { name: string; slug?: string; ownerName?: string; ownerEmail: string }): Promise<OwnerResult> {
    return this.call<OwnerResult>("POST", "", input);
  }
  async suspend(id: string, reason?: string): Promise<Org> {
    return (await this.call<{ org: Org }>("POST", `/${encodeURIComponent(id)}`, { action: "suspend", reason })).org;
  }
  async reactivate(id: string): Promise<Org> {
    return (await this.call<{ org: Org }>("POST", `/${encodeURIComponent(id)}`, { action: "reactivate" })).org;
  }
  addOwner(id: string, input: { name?: string; email: string }): Promise<OwnerResult> {
    return this.call<OwnerResult>("POST", `/${encodeURIComponent(id)}`, { action: "add-owner", ...input });
  }
  resendSetup(id: string, userId: string): Promise<{ setupLink: string; emailed: boolean }> {
    return this.call("POST", `/${encodeURIComponent(id)}`, { action: "resend-setup", userId });
  }
}

/** Search the list by name, sign-in name or owner (name or email). */
export function searchOrgs(orgs: Org[], q: string): Org[] {
  const t = q.trim().toLowerCase();
  if (!t) return orgs;
  return orgs.filter((o) => o.name.toLowerCase().includes(t) || o.slug.includes(t) || o.owners.some((w) => w.email.includes(t) || w.name.toLowerCase().includes(t)));
}
