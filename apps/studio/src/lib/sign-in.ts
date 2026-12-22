import "server-only";
import { redirect } from "next/navigation";
import { audit } from "./audit";
import { startSession } from "./auth";
import { loginThrottle } from "./login-throttle";
import { withOrg } from "./org-context";
import type { SecondStep } from "./two-factor";

/** The end of a password sign-in, with or without a second step: the session, the audit entry, and where to go. */
export async function finishSignIn(user: { id: string; name: string; email: string; mustChangePassword: boolean }, next: string, via?: SecondStep): Promise<{ error: string }> {
  const active = await startSession(user.id, { mfa: !!via });
  if (!active) return { error: "Your account isn't part of an active organization. Ask an owner to add you." };
  loginThrottle.succeed(user.email);
  await withOrg(active, () => audit(user, "auth.sign-in", { type: "user", id: user.id, label: user.email }, via && { secondStep: via }));
  redirect(user.mustChangePassword ? "/settings/account?tab=security&required=1" : next);
}
