import "server-only";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { rootPrisma } from "./db";
import { passkeyHost } from "./passkey-host";
import { PUBLIC_URL } from "./public-url";

/**
 * Passkeys and security keys (WebAuthn) as the second step of a password sign-in (lib/two-factor.ts). Only public keys
 * are kept. A key answers for this server's own address and nobody else's, which is why a look-alike site can't use it.
 */

const MS = 10 * 60_000;
export const passkeysAvailable = () => passkeyHost(PUBLIC_URL) !== null;

/** What a browser is asked to sign works once, for one person and one purpose ("add", "confirm", or one sign-in). */
async function issue(userId: string, purpose: string, challenge: string) {
  await rootPrisma.passkeyChallenge.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date() } }, { userId, purpose }] } });
  await rootPrisma.passkeyChallenge.create({ data: { challenge, userId, purpose, expiresAt: new Date(Date.now() + MS) } });
}
const redeem = async (userId: string, purpose: string, challenge: string) => (await rootPrisma.passkeyChallenge.deleteMany({ where: { challenge, userId, purpose, expiresAt: { gt: new Date() } } })).count === 1;

const transportsOf = (t: string[]) => t as NonNullable<Parameters<typeof generateAuthenticationOptions>[0]["allowCredentials"]>[number]["transports"];

/** Ask the browser to make a passkey for this account. */
export async function passkeyToAdd(user: { id: string; name: string; email: string }, orgName: string) {
  const host = passkeyHost(PUBLIC_URL);
  if (!host) return null;
  const have = await rootPrisma.passkey.findMany({ where: { userId: user.id }, select: { credentialId: true, transports: true } });
  const options = await generateRegistrationOptions({
    rpID: host,
    rpName: orgName,
    userName: user.email,
    userDisplayName: user.name,
    userID: new TextEncoder().encode(user.id),
    attestationType: "none",
    // The same device can't be added twice.
    excludeCredentials: have.map((k) => ({ id: k.credentialId, transports: transportsOf(k.transports) })),
    // Older security keys can do neither: the password is the other step, so touching the key is enough.
    authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
  });
  await issue(user.id, "add", options.challenge);
  return options;
}

export async function savePasskey(userId: string, response: RegistrationResponseJSON, name: string): Promise<boolean> {
  const host = passkeyHost(PUBLIC_URL);
  if (!host) return false;
  try {
    const v = await verifyRegistrationResponse({ response, expectedChallenge: (c) => redeem(userId, "add", c), expectedOrigin: new URL(PUBLIC_URL).origin, expectedRPID: host, requireUserVerification: false });
    if (!v.verified) return false;
    const k = v.registrationInfo.credential;
    await rootPrisma.passkey.create({ data: { userId, credentialId: k.id, publicKey: new Uint8Array(k.publicKey), counter: BigInt(k.counter), transports: k.transports ?? [], name } });
    return true;
  } catch (e) {
    console.warn("[passkeys] not added:", e instanceof Error ? e.message : e);
    return false;
  }
}

/** Ask the browser for one of this person's passkeys. Null when they have none (or it can't work at this address). */
export async function passkeyToUse(userId: string, purpose: string) {
  const host = passkeyHost(PUBLIC_URL);
  const keys = host ? await rootPrisma.passkey.findMany({ where: { userId }, select: { credentialId: true, transports: true } }) : [];
  if (!host || !keys.length) return null;
  const options = await generateAuthenticationOptions({ rpID: host, allowCredentials: keys.map((k) => ({ id: k.credentialId, transports: transportsOf(k.transports) })), userVerification: "preferred" });
  await issue(userId, purpose, options.challenge);
  return options;
}

/** Whether this is a right answer to what was asked, from a passkey of this very person. */
export async function checkPasskey(userId: string, purpose: string, response: AuthenticationResponseJSON): Promise<boolean> {
  const host = passkeyHost(PUBLIC_URL);
  if (!host || typeof response?.id !== "string") return false;
  const key = await rootPrisma.passkey.findUnique({ where: { credentialId: response.id } });
  if (!key || key.userId !== userId) return false;
  try {
    const v = await verifyAuthenticationResponse({
      response,
      expectedChallenge: (c) => redeem(userId, purpose, c),
      expectedOrigin: new URL(PUBLIC_URL).origin,
      expectedRPID: host,
      credential: { id: key.credentialId, publicKey: new Uint8Array(key.publicKey), counter: Number(key.counter), transports: transportsOf(key.transports) },
      requireUserVerification: false,
    });
    if (!v.verified) return false;
    await rootPrisma.passkey.update({ where: { id: key.id }, data: { counter: BigInt(v.authenticationInfo.newCounter), lastUsedAt: new Date() } });
    return true;
  } catch (e) {
    // Also when a key's use count goes backwards, which a copied key would cause.
    console.warn("[passkeys] refused:", e instanceof Error ? e.message : e);
    return false;
  }
}
