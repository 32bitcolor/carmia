import "server-only";
import { randomBytes } from "node:crypto";
import { createRemoteJWKSet, customFetch, exportJWK, generateKeyPair, importJWK, jwtVerify, SignJWT, type JWK, type JWTPayload } from "jose";
import { requireCourse } from "./access";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { open, seal } from "./secrets";
import { prisma, rootPrisma } from "./db";
import { withOrg } from "./org-context";
import { liveStats, recordAnswers, recordSurveyResponse } from "./live-packages";
import { readLiveCourse } from "./live-docs";
import { decrypt, encrypt } from "./reviews";
import { PUBLIC_URL } from "./public-url";
import { sha256 } from "./hash";
import { connectionFetch } from "./connection-fetch";
import { sessionKey } from "./session-secret";

/*
 * LTI 1.3 (IMS LTI Core 1.3, Deep Linking 2.0, Assignment and Grade Services 2.0, Dynamic Registration 1.0).
 *
 * Carmia is the tool; an LMS is a platform. A course is made available to LMSs as an "LTI link" (a live
 * package with standard "lti", so Publish update and turning it off work like share links). In the LMS an
 * instructor adds Carmia as an activity and picks the course (deep linking); learners then launch it,
 * their progress is kept here (it follows them between devices), and their result goes to the LMS gradebook.
 */

export const LTI_URLS = {
  login: `${PUBLIC_URL}/api/lti/login`,
  launch: `${PUBLIC_URL}/api/lti/launch`,
  jwks: `${PUBLIC_URL}/api/lti/jwks`,
  deepLink: `${PUBLIC_URL}/api/lti/launch`,
};
const C = "https://purl.imsglobal.org/spec/lti/claim/";
const DL = "https://purl.imsglobal.org/spec/lti-dl/claim/";
const AGS = "https://purl.imsglobal.org/spec/lti-ags/claim/endpoint";
const SCORE_SCOPE = "https://purl.imsglobal.org/spec/lti-ags/scope/score";
const STATE_MINUTES = 10;

/* ------------------------------------------------------------------ keys */

type ToolKey = { kid: string; privateKey: CryptoKey; publicJwk: JWK };
const g = globalThis as unknown as { __cfLtiKey?: Promise<ToolKey>; __cfLtiTokens?: Map<string, { token: string; until: number }> };

/** Carmia's RS256 signing key, made on first use and kept sealed in the database. */
function toolKey(): Promise<ToolKey> {
  g.__cfLtiKey ??= (async () => {
    let row = await prisma.ltiKey.findFirst({ orderBy: { createdAt: "desc" } });
    if (!row) {
      const { privateKey, publicKey } = await generateKeyPair("RS256", { extractable: true });
      const kid = randomBytes(12).toString("base64url");
      const publicJwk = { ...(await exportJWK(publicKey)), kid, alg: "RS256", use: "sig" };
      row = await prisma.ltiKey.create({ data: { kid, privateSealed: seal(await exportJWK(privateKey)), publicJwk } });
    }
    const jwk = open<JWK>(row.privateSealed);
    if (!jwk) throw new Error("The LTI key can't be read (SESSION_SECRET changed?).");
    return { kid: row.kid, privateKey: (await importJWK(jwk, "RS256")) as CryptoKey, publicJwk: row.publicJwk as JWK };
  })().catch((e) => {
    g.__cfLtiKey = undefined;
    throw e;
  });
  return g.__cfLtiKey;
}

export async function jwks() {
  return { keys: [(await toolKey()).publicJwk] };
}

const toolJwt = async (claims: JWTPayload, minutes = 5) => {
  const k = await toolKey();
  return new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: k.kid, typ: "JWT" }).setIssuedAt().setExpirationTime(`${minutes}m`).setJti(randomBytes(16).toString("hex")).sign(k.privateKey);
};

/** Short-lived HS256 tokens for our own pages (the deep-link picker, a learner's session). */
const signLocal = (claims: JWTPayload, audience: string, ttl: string) => new SignJWT(claims).setProtectedHeader({ alg: "HS256" }).setAudience(audience).setIssuedAt().setExpirationTime(ttl).sign(sessionKey());
const verifyLocal = async <T>(token: string, audience: string): Promise<T | null> => jwtVerify(token, sessionKey(), { audience }).then((r) => r.payload as T, () => null);

/* ------------------------------------------------------------- platforms */

type PlatformInput = { name?: string; issuer: string; clientId: string; deploymentId?: string; authLoginUrl: string; authTokenUrl: string; jwksUrl: string };

const httpUrl = (v: string, label: string) => {
  try {
    const u = new URL(v.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    return u.toString();
  } catch {
    throw new Error(`${label} must be a web address (https://…).`);
  }
};

export async function listPlatforms() {
  return prisma.ltiPlatform.findMany({ orderBy: { createdAt: "asc" } });
}

export async function addPlatform(user: SessionUser, input: PlatformInput, source = "manual") {
  if (user.role !== "OWNER") throw new Error("Only an owner can connect an LMS.");
  const issuer = input.issuer.trim();
  const clientId = input.clientId.trim();
  if (!issuer || !clientId) throw new Error("Give the platform's issuer and the client id it gave Carmia.");
  const data = {
    name: (input.name?.trim() || new URL(httpUrl(issuer, "The issuer")).host).slice(0, 80),
    deploymentIds: input.deploymentId?.trim() ? [input.deploymentId.trim()] : [],
    authLoginUrl: httpUrl(input.authLoginUrl, "The authentication request URL"),
    authTokenUrl: httpUrl(input.authTokenUrl, "The access token URL"),
    jwksUrl: httpUrl(input.jwksUrl, "The public keyset URL"),
    source,
  };
  await freeForUs(user.orgId, issuer, clientId);
  const row = await prisma.ltiPlatform.upsert({ where: { issuer_clientId: { issuer, clientId } }, create: { issuer, clientId, ...data }, update: { ...data, disconnectedAt: null } });
  await audit(user, "lti.platform-added", { type: "lti", id: row.id, label: row.name }, { issuer, source });
  return row;
}

export async function removePlatform(user: SessionUser, id: string) {
  if (user.role !== "OWNER") throw new Error("Only an owner can disconnect an LMS.");
  const row = await prisma.ltiPlatform.update({ where: { id }, data: { disconnectedAt: new Date() } });
  await audit(user, "lti.platform-removed", { type: "lti", id, label: row.name });
}

/** Switch a disconnected LMS on again: its links work, and learners carry on where they were. */
export async function reconnectPlatform(user: SessionUser, id: string) {
  if (user.role !== "OWNER") throw new Error("Only an owner can connect an LMS.");
  const row = await prisma.ltiPlatform.update({ where: { id }, data: { disconnectedAt: null } });
  await audit(user, "lti.platform-added", { type: "lti", id, label: row.name }, { issuer: row.issuer, source: "reconnected" });
}

/** An LMS belongs to one organization at a time. One that another organization has disconnected is free to connect. */
const freeForUs = (orgId: string, issuer: string, clientId: string) => rootPrisma.ltiPlatform.deleteMany({ where: { issuer, clientId, orgId: { not: orgId }, disconnectedAt: { not: null } } });

/** What disconnecting each LMS would interrupt: how many learners have opened courses from it, and how many courses. */
export async function platformUse(): Promise<Map<string, { learners: number; courses: number }>> {
  const where = { ltiPlatformId: { not: null } };
  // One row per learner and per course, however many launches there were.
  const [learners, courses] = await Promise.all([prisma.liveSession.groupBy({ by: ["ltiPlatformId", "ltiUser"], where }), prisma.liveSession.groupBy({ by: ["ltiPlatformId", "livePackageId"], where })]);
  const use = new Map<string, { learners: number; courses: number }>();
  const at = (id: string) => use.get(id) ?? use.set(id, { learners: 0, courses: 0 }).get(id)!;
  for (const r of learners) at(r.ltiPlatformId!).learners++;
  for (const r of courses) at(r.ltiPlatformId!).courses++;
  return use;
}

/* --------------------------------------------------- dynamic registration */

const REG_DAYS = 7;

/** A one-time registration link for an LMS admin to paste into their LMS (LTI Dynamic Registration). */
export async function createRegistrationLink(user: SessionUser) {
  if (user.role !== "OWNER") throw new Error("Only an owner can connect an LMS.");
  const token = randomBytes(24).toString("base64url");
  await prisma.ltiRegistration.create({ data: { tokenHash: sha256(token), createdById: user.id, expiresAt: new Date(Date.now() + REG_DAYS * 86_400_000) } });
  await audit(user, "lti.registration-link", { type: "lti", id: "", label: "Registration link" }, {});
  return { url: `${PUBLIC_URL}/api/lti/register?token=${token}`, expiresAt: new Date(Date.now() + REG_DAYS * 86_400_000) };
}

type PlatformConfig = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  registration_endpoint: string;
  "https://purl.imsglobal.org/spec/lti-platform-configuration"?: { product_family_code?: string; messages_supported?: { type: string }[] };
};

/** The LMS opened our registration link: read its configuration, register Carmia with it, remember it. */
export async function dynamicRegister(token: string, openidConfiguration: string, registrationToken?: string) {
  // The registration link names the organization that made it; the LMS is connected to that organization.
  const reg = await rootPrisma.ltiRegistration.findFirst({ where: { tokenHash: sha256(token), org: { status: "ACTIVE" } } });
  if (!reg || reg.usedAt || reg.expiresAt < new Date()) throw new Error("This registration link has expired or was already used. Ask a Carmia owner for a new one.");
  return withOrg(reg.orgId, () => registerWith(reg, openidConfiguration, registrationToken));
}

async function registerWith(reg: { tokenHash: string; createdById: string }, openidConfiguration: string, registrationToken?: string) {
  const cfgUrl = httpUrl(openidConfiguration, "openid_configuration");
  const cfg = (await connectionFetch(cfgUrl, { headers: { accept: "application/json", ...(registrationToken && { authorization: `Bearer ${registrationToken}` }) }, signal: AbortSignal.timeout(15_000) }).then((r) => {
    if (!r.ok) throw new Error(`The LMS's configuration couldn't be read (${r.status}).`);
    return r.json();
  })) as PlatformConfig;
  for (const k of ["issuer", "authorization_endpoint", "token_endpoint", "jwks_uri", "registration_endpoint"] as const) if (typeof cfg[k] !== "string") throw new Error(`The LMS's configuration has no ${k}.`);
  // The configuration must come from the issuer it names (Dynamic Registration §3.5.1).
  if (!cfgUrl.startsWith(cfg.issuer.replace(/\/?$/, ""))) throw new Error("The LMS's configuration doesn't belong to its issuer.");
  const domain = new URL(PUBLIC_URL).host;
  const body = {
    application_type: "web",
    response_types: ["id_token"],
    grant_types: ["implicit", "client_credentials"],
    initiate_login_uri: LTI_URLS.login,
    redirect_uris: [LTI_URLS.launch],
    client_name: "Carmia",
    jwks_uri: LTI_URLS.jwks,
    logo_uri: `${PUBLIC_URL}/icon.svg`,
    token_endpoint_auth_method: "private_key_jwt",
    scope: [SCORE_SCOPE, "https://purl.imsglobal.org/spec/lti-ags/scope/lineitem.readonly"].join(" "),
    "https://purl.imsglobal.org/spec/lti-tool-configuration": {
      domain,
      target_link_uri: LTI_URLS.launch,
      description: "Interactive courses made in Carmia",
      claims: ["iss", "sub", "name", "given_name", "family_name", "email"],
      messages: [
        { type: "LtiDeepLinkingRequest", target_link_uri: LTI_URLS.launch, label: "Carmia course", placements: ["ContentArea"] },
        { type: "LtiResourceLinkRequest", target_link_uri: LTI_URLS.launch },
      ],
    },
  };
  const res = await connectionFetch(cfg.registration_endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", ...(registrationToken && { authorization: `Bearer ${registrationToken}` }) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const out = (await res.json().catch(() => ({}))) as { client_id?: string; "https://purl.imsglobal.org/spec/lti-tool-configuration"?: { deployment_id?: string } };
  if (!res.ok || !out.client_id) throw new Error(`The LMS didn't accept the registration (${res.status}).`);
  const deploymentId = out["https://purl.imsglobal.org/spec/lti-tool-configuration"]?.deployment_id;
  const family = cfg["https://purl.imsglobal.org/spec/lti-platform-configuration"]?.product_family_code;
  const name = `${family ? family[0]!.toUpperCase() + family.slice(1) : "LMS"} (${new URL(cfg.issuer).host})`;
  const issuer = cfg.issuer;
  const data = { name, deploymentIds: deploymentId ? [deploymentId] : [], authLoginUrl: cfg.authorization_endpoint, authTokenUrl: cfg.token_endpoint, jwksUrl: cfg.jwks_uri, source: "dynamic" };
  const row = await prisma.ltiPlatform.upsert({ where: { issuer_clientId: { issuer, clientId: out.client_id } }, create: { issuer, clientId: out.client_id, ...data }, update: { ...data, disconnectedAt: null } });
  await prisma.ltiRegistration.update({ where: { tokenHash: reg.tokenHash }, data: { usedAt: new Date(), platformId: row.id } });
  await audit({ id: reg.createdById, name: "LTI registration" }, "lti.platform-added", { type: "lti", id: row.id, label: row.name }, { issuer, source: "dynamic" });
  return row;
}

/* ------------------------------------------------------------ OIDC login */

/** Third-party initiated login (LTI Core §5.1.1): remember a state and nonce, then send the browser to the LMS. */
export async function loginRedirect(p: URLSearchParams): Promise<string> {
  const iss = p.get("iss") ?? "";
  const clientId = p.get("client_id");
  const loginHint = p.get("login_hint");
  if (!iss || !loginHint) throw new Error("The LMS's login request is missing iss or login_hint.");
  // Issuer + client id are unique across the install, so the LMS names its organization.
  const platforms = await rootPrisma.ltiPlatform.findMany({ where: { issuer: iss, disconnectedAt: null, ...(clientId && { clientId }), org: { status: "ACTIVE" } } });
  if (platforms.length !== 1) throw new Error(platforms.length ? "More than one connection matches this LMS: it must send its client_id." : "This LMS isn't connected to Carmia. Ask a Carmia owner to connect it (Admin → LMS connections).");
  const platform = platforms[0]!;
  const state = randomBytes(24).toString("base64url");
  const nonce = randomBytes(24).toString("base64url");
  await prisma.ltiState.create({ data: { state, nonce, platformId: platform.id } });
  // Old states go after a day (only the last 10 minutes are valid).
  void prisma.ltiState.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 86_400_000) } } }).catch(() => undefined);
  const u = new URL(platform.authLoginUrl);
  const q = { scope: "openid", response_type: "id_token", response_mode: "form_post", prompt: "none", client_id: platform.clientId, redirect_uri: LTI_URLS.launch, login_hint: loginHint, state, nonce, ...(p.get("lti_message_hint") && { lti_message_hint: p.get("lti_message_hint")! }) };
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  return u.toString();
}

/* ---------------------------------------------------------------- launch */

type LaunchClaims = JWTPayload & Record<string, unknown>;
type Platform = Awaited<ReturnType<typeof rootPrisma.ltiPlatform.findUniqueOrThrow>>;
const jwkSets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

/** Check the LMS's signed launch (state, signature, issuer, audience, nonce, deployment) and return its claims. */
export async function verifyLaunch(idToken: string, state: string): Promise<{ platform: Platform; claims: LaunchClaims }> {
  const st = await prisma.ltiState.findUnique({ where: { state } });
  if (!st || st.usedAt || Date.now() - st.createdAt.getTime() > STATE_MINUTES * 60_000) throw new Error("This launch has expired. Go back to your course and open the activity again.");
  await prisma.ltiState.update({ where: { state }, data: { usedAt: new Date() } });
  const platform = await rootPrisma.ltiPlatform.findFirst({ where: { id: st.platformId, disconnectedAt: null, org: { status: "ACTIVE" } } });
  if (!platform) throw new Error("This LMS is no longer connected to Carmia.");
  let set = jwkSets.get(platform.jwksUrl);
  if (!set) jwkSets.set(platform.jwksUrl, (set = createRemoteJWKSet(new URL(platform.jwksUrl), { [customFetch]: connectionFetch })));
  const { payload } = await jwtVerify(idToken, set, { issuer: platform.issuer, audience: platform.clientId, clockTolerance: 60 }).catch((e: Error) => {
    throw new Error(`The LMS's launch couldn't be verified (${e.message}).`);
  });
  const claims = payload as LaunchClaims;
  if (claims.nonce !== st.nonce) throw new Error("The launch doesn't match its login request.");
  if (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== platform.clientId) throw new Error("The launch is for a different tool.");
  if (claims[`${C}version`] !== "1.3.0") throw new Error("Only LTI 1.3 launches are supported.");
  const deployment = String(claims[`${C}deployment_id`] ?? "");
  if (!deployment) throw new Error("The launch has no deployment id.");
  const deploymentIds = platform.deploymentIds.length ? platform.deploymentIds : [deployment];
  if (!deploymentIds.includes(deployment)) throw new Error("This deployment of Carmia isn't registered. Ask a Carmia owner to add it.");
  await rootPrisma.ltiPlatform.update({ where: { id: platform.id }, data: { deploymentIds, lastLaunchAt: new Date(), launches: { increment: 1 } } });
  return { platform, claims };
}

export const messageType = (c: LaunchClaims) => String(c[`${C}message_type`] ?? "");
const isInstructor = (c: LaunchClaims) => ((c[`${C}roles`] as string[] | undefined) ?? []).some((r) => /#(Instructor|Administrator|ContentDeveloper|TeachingAssistant)$/.test(r) || /membership#Instructor|institution\/person#Administrator/.test(r));

/** A learner's launch of a course: their session (progress and grade column), and what the player needs. */
export async function startLearnerLaunch(platform: Platform, c: LaunchClaims) {
  // Everything a launch touches is in the LMS connection's organization.
  return withOrg(platform.orgId, () => learnerLaunch(platform, c));
}

async function learnerLaunch(platform: Platform, c: LaunchClaims) {
  const custom = (c[`${C}custom`] ?? {}) as Record<string, unknown>;
  const packageId = String(custom.cf_package ?? custom.courseforge_package ?? "");
  const row = packageId ? await prisma.livePackage.findUnique({ where: { id: packageId }, include: { course: { select: { deletedAt: true } } } }) : null;
  if (!row || row.standard !== "lti") throw new Error("This activity doesn't point to a Carmia course. Ask your instructor to choose the course again.");
  if (row.revokedAt || row.course.deletedAt) throw new Error("This course has been withdrawn. Ask your training team for help.");
  const sub = String(c.sub ?? "");
  const link = String((c[`${C}resource_link`] as { id?: string } | undefined)?.id ?? "");
  if (!sub || !link) throw new Error("The launch has no user or resource link.");
  const session = sha256(`${platform.id}|${sub}|${link}`).slice(0, 32);
  const ags = c[AGS] as { scope?: string[]; lineitem?: string } | undefined;
  const lineItem = ags?.lineitem && ags.scope?.includes(SCORE_SCOPE) ? ags.lineitem : null;
  const name = String(c.name ?? [c.given_name, c.family_name].filter(Boolean).join(" ") ?? "").slice(0, 80) || null;
  const email = typeof c.email === "string" ? c.email.slice(0, 200) : null;
  const s = await prisma.liveSession.upsert({
    where: { livePackageId_session: { livePackageId: row.id, session } },
    create: { livePackageId: row.id, session, ltiPlatformId: platform.id, ltiUser: sub, ltiLineItem: lineItem, guestName: name, guestEmail: email },
    update: { ltiPlatformId: platform.id, ltiUser: sub, ...(lineItem && { ltiLineItem: lineItem }), ...(name && { guestName: name }), ...(email && { guestEmail: email }) },
  });
  await prisma.livePackage.update({ where: { id: row.id }, data: { launches: { increment: 1 }, lastLaunchAt: new Date() }, select: { id: true } });
  const token = await signLocal({ sid: s.id }, "lti-session", "12h");
  return { title: row.title, packageToken: decrypt(row.tokenEnc), sessionToken: token, state: s.state, instructor: isInstructor(c), returnUrl: (c[`${C}launch_presentation`] as { return_url?: string } | undefined)?.return_url };
}

/* ---------------------------------------------------------- deep linking */

type DeepLinkContext = { pid: string; dep: string; ret: string; data?: string };

/** An instructor adding Carmia to their course: what the picker needs. */
export async function startDeepLink(platform: Platform, c: LaunchClaims) {
  return withOrg(platform.orgId, () => deepLink(platform, c));
}

async function deepLink(platform: Platform, c: LaunchClaims) {
  const s = (c[`${DL}deep_linking_settings`] ?? {}) as { deep_link_return_url?: string; data?: string; accept_types?: string[] };
  if (!s.deep_link_return_url) throw new Error("The LMS didn't say where to return the chosen course.");
  if (s.accept_types && !s.accept_types.includes("ltiResourceLink")) throw new Error("This LMS placement doesn't accept links to courses.");
  const ctx: DeepLinkContext = { pid: platform.id, dep: String(c[`${C}deployment_id`]), ret: httpUrl(s.deep_link_return_url, "The LMS's return address"), ...(s.data && { data: s.data }) };
  const packages = await prisma.livePackage.findMany({ where: { standard: "lti", revokedAt: null, course: { deletedAt: null } }, orderBy: { title: "asc" }, select: { id: true, title: true, version: true, publishedAt: true } });
  return { token: await signLocal(ctx as unknown as JWTPayload, "lti-deeplink", "1h"), packages };
}

/** The instructor chose a course: the signed response the browser posts back to the LMS. */
export async function deepLinkResponse(token: string, packageId: string | null) {
  const ctx = await verifyLocal<DeepLinkContext>(token, "lti-deeplink");
  if (!ctx) throw new Error("This page has expired. Start again from your LMS.");
  const platform = await rootPrisma.ltiPlatform.findFirst({ where: { id: ctx.pid, disconnectedAt: null, org: { status: "ACTIVE" } } });
  if (!platform) throw new Error("This LMS is no longer connected to Carmia.");
  const pkg = packageId ? await withOrg(platform.orgId, () => prisma.livePackage.findUnique({ where: { id: packageId }, select: { id: true, title: true, standard: true, revokedAt: true } })) : null;
  if (packageId && (!pkg || pkg.standard !== "lti" || pkg.revokedAt)) throw new Error("That course isn't available to LMSs any more.");
  const items = pkg ? [{ type: "ltiResourceLink", title: pkg.title, url: LTI_URLS.launch, custom: { cf_package: pkg.id }, lineItem: { scoreMaximum: 100, label: pkg.title, resourceId: pkg.id } }] : [];
  const jwt = await toolJwt({
    iss: platform.clientId,
    aud: platform.issuer,
    nonce: randomBytes(16).toString("hex"),
    [`${C}message_type`]: "LtiDeepLinkingResponse",
    [`${C}version`]: "1.3.0",
    [`${C}deployment_id`]: ctx.dep,
    ...(ctx.data && { [`${DL}data`]: ctx.data }),
    [`${DL}content_items`]: items,
  });
  return { returnUrl: ctx.ret, jwt };
}

/* ------------------------------------------------------ progress + grade */

const STATUSES = ["completed", "passed", "failed", "incomplete"] as const;

/** Progress from a learner's LTI launch: kept here (with their place in the course) and sent to the gradebook. */
export async function recordLtiEvent(body: unknown): Promise<{ status: number }> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const claims = typeof b.t === "string" ? await verifyLocal<{ sid: string }>(b.t, "lti-session") : null;
  if (!claims) return { status: 401 };
  const orgId = await orgOfSession(claims.sid);
  if (!orgId) return { status: 404 };
  return withOrg(orgId, () => ltiEvent(b, claims));
}

/** The organization a learner's LTI session belongs to (its signed token carries the session id). */
async function orgOfSession(sid: string) {
  return (await rootPrisma.liveSession.findFirst({ where: { id: sid, org: { status: "ACTIVE" } }, select: { orgId: true } }))?.orgId ?? null;
}

async function ltiEvent(b: Record<string, unknown>, claims: { sid: string }): Promise<{ status: number }> {
  const status = STATUSES.find((s) => s === b.status);
  const progress = typeof b.progress === "number" && Number.isFinite(b.progress) ? Math.min(1, Math.max(0, b.progress)) : null;
  const score = typeof b.score === "number" && Number.isFinite(b.score) ? Math.round(Math.min(100, Math.max(0, b.score))) : null;
  if (!status || progress === null) return { status: 400 };
  const prev = await prisma.liveSession.findUnique({ where: { id: claims.sid }, include: { livePackage: { select: { version: true, revokedAt: true } } } });
  if (!prev || prev.livePackage.revokedAt) return { status: 404 };
  const state = b.state && typeof b.state === "object" && JSON.stringify(b.state).length <= 200_000 ? (b.state as object) : undefined;
  const finished = status !== "incomplete";
  // A result only moves forward: a late, out-of-order message can't un-complete it.
  const keep = prev.status !== "incomplete" && status === "incomplete";
  const s = await prisma.liveSession.update({
    where: { id: prev.id },
    data: {
      ...(state && { state }),
      ...(keep ? {} : { status, progress: Math.max(prev.progress, progress), score: score ?? prev.score, version: prev.livePackage.version, finishedAt: finished ? (prev.finishedAt ?? new Date()) : null }),
    },
  });
  void sendGrade(s.id).catch((e) => console.error("LTI grade passback failed", e));
  return { status: 204 };
}

/** What the gradebook gets for a session's result (null: nothing to send yet). */
function gradeFor(s: { status: string; score: number | null; progress: number }) {
  if (s.status === "incomplete") return { activityProgress: s.progress > 0 ? "InProgress" : "Initialized", gradingProgress: "NotReady" } as const;
  const given = s.score ?? (s.status === "failed" ? 0 : 100);
  return { scoreGiven: given, scoreMaximum: 100, activityProgress: "Completed", gradingProgress: "FullyGraded" } as const;
}

async function accessToken(p: Platform): Promise<string> {
  g.__cfLtiTokens ??= new Map();
  const cached = g.__cfLtiTokens.get(p.id);
  if (cached && cached.until > Date.now() + 30_000) return cached.token;
  const assertion = await toolJwt({ iss: p.clientId, sub: p.clientId, aud: p.authTokenUrl });
  const res = await connectionFetch(p.authTokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer", client_assertion: assertion, scope: SCORE_SCOPE }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!res.ok || !j.access_token) throw new Error(`The LMS refused a grade token (${res.status}).`);
  g.__cfLtiTokens.set(p.id, { token: j.access_token, until: Date.now() + (j.expires_in ?? 3600) * 1000 });
  return j.access_token;
}

/** Post a session's result to its LMS grade column (Assignment and Grade Services), if it changed. */
async function sendGrade(sessionId: string) {
  const s = await prisma.liveSession.findUnique({ where: { id: sessionId }, include: { ltiPlatform: true } });
  if (!s?.ltiLineItem || !s.ltiPlatform || s.ltiPlatform.disconnectedAt || !s.ltiUser) return false;
  const grade = gradeFor(s);
  const key = JSON.stringify(grade);
  if (key === s.ltiScoreSent) return false;
  const url = new URL(s.ltiLineItem);
  url.pathname = `${url.pathname.replace(/\/$/, "")}/scores`;
  const res = await connectionFetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${await accessToken(s.ltiPlatform)}`, "content-type": "application/vnd.ims.lis.v1.score+json" },
    body: JSON.stringify({ userId: s.ltiUser, ...grade, timestamp: new Date().toISOString() }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`The LMS didn't take the grade (${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}).`);
  await prisma.liveSession.update({ where: { id: s.id }, data: { ltiScoreSent: key } });
  return true;
}

/* ------------------------------------------------- courses offered to LMSs */

export async function listLtiLinks(courseId: string) {
  const rows = await prisma.livePackage.findMany({ where: { courseId, standard: "lti" }, orderBy: { createdAt: "desc" } });
  const stats = await liveStats(rows.map((r) => r.id));
  return rows.map((r) => ({ id: r.id, title: r.title, version: r.version, publishedAt: r.publishedAt, off: !!r.revokedAt, launches: r.launches, lastLaunchAt: r.lastLaunchAt, languages: r.languages, stats: stats.get(r.id) ?? null, createdAt: r.createdAt }));
}

/** Offer a course to connected LMSs: instructors can then pick it when they add Carmia to a course. */
/** `languages`: translations to publish with the course (learners choose at launch): "all" or language tags. */
export async function createLtiLink(user: SessionUser, courseId: string, title?: string, languages?: import("./multilang").LanguageSelection) {
  if (user.role === "VIEWER") throw new Error("Viewers can't publish courses.");
  await requireCourse(user, courseId, "edit");
  await (await import("./image-review")).assertNoPendingImages(courseId);
  const course = await readLiveCourse(courseId, user);
  if (!course) throw new Error("That course doesn't exist.");
  const ml = await (await import("./live-packages")).packageEditions(user, course, languages);
  const token = randomBytes(18).toString("base64url");
  const row = await prisma.livePackage.create({
    data: { courseId, standard: "lti", title: (title?.trim() || course.title).slice(0, 120), tokenHash: sha256(token), tokenEnc: encrypt(token), snapshot: course as object, languages: ml.languages, editions: (ml.editions as object[] | null) ?? undefined, createdById: user.id },
  });
  await audit(user, "lti.link-created", { type: "course", id: courseId, label: course.title }, { title: row.title, ...(ml.languages.length && { languages: ml.languages }) });
  return { id: row.id, title: row.title, languages: ml.languages };
}

/** Survey answers from a learner's LTI launch (the player posts them next to /events). */
export async function recordLtiSurvey(body: unknown): Promise<{ status: number }> {
  const s = await ltiSession(body);
  return "status" in s ? s : withOrg(s.orgId, () => recordSurveyResponse(s, body));
}

/** Knowledge-check and quiz answers from a learner's LTI launch (question analytics). */
export async function recordLtiAnswers(body: unknown): Promise<{ status: number }> {
  const s = await ltiSession(body);
  return "status" in s ? s : withOrg(s.orgId, () => recordAnswers(s, body));
}

/** The launch a player report belongs to, from the signed session token in its body. */
async function ltiSession(body: unknown): Promise<{ packageId: string; session: string; orgId: string } | { status: number }> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const claims = typeof b.t === "string" ? await verifyLocal<{ sid: string }>(b.t, "lti-session") : null;
  if (!claims) return { status: 401 };
  const s = await rootPrisma.liveSession.findFirst({ where: { id: claims.sid, org: { status: "ACTIVE" } }, select: { livePackageId: true, session: true, orgId: true } });
  return s ? { packageId: s.livePackageId, session: s.session, orgId: s.orgId } : { status: 404 };
}
