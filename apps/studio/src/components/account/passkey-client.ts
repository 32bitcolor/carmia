import { WebAuthnError } from "@simplewebauthn/browser";

/** Why the browser didn't use or make a passkey, in words that help. Null: the person closed the prompt. */
export function passkeyProblem(e: unknown): string | null {
  const name = e instanceof Error ? e.name : "";
  if (name === "NotAllowedError" || name === "AbortError") return null;
  if (e instanceof WebAuthnError && e.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return "This device already has a passkey for your account.";
  if (name === "SecurityError") return "Your browser doesn't allow passkeys at this address. Open Carmia at its usual https:// address.";
  if (name === "NotSupportedError" || !globalThis.PublicKeyCredential) return "This browser can't use passkeys. Try another one, or use a code instead.";
  return "Your browser couldn't use a passkey. Try again, or use a code instead.";
}
