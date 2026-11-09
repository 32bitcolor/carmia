import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { audit } from "@/lib/audit";
import { startSession } from "@/lib/auth";
import { orgSettings } from "@/lib/org";
import { SignInRefused, accountFor, publicBase, redeemCode, syncTavoro, tavoroConfig } from "@/lib/tavoro";
import { PENDING_COOKIE, openPending } from "../pending";

// Tavoro sends the browser back here with a one-time code (docs/TAVORO.md).
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const jar = await cookies();
  const pending = await openPending(jar.get(PENDING_COOKIE)?.value);
  jar.delete({ name: PENDING_COOKIE, path: "/auth/tavoro" });
  const fail = (message: string) => NextResponse.redirect(new URL(`/login?tavoro_error=${encodeURIComponent(message)}`, publicBase()));

  const org = await orgSettings();
  const c = tavoroConfig(org);
  if (!c) return fail("Sign in with Tavoro isn’t set up here.");
  if (!pending || !sp.get("state") || sp.get("state") !== pending.state) return fail("That sign-in took too long or started in another browser. Try again.");
  if (sp.get("iss") && sp.get("iss") !== c.url) return fail("The reply came from a different Tavoro.");
  if (sp.get("error")) return fail("Tavoro didn’t sign you in. Try again.");
  const code = sp.get("code");
  if (!code) return fail("Tavoro’s reply had no sign-in code.");

  let user;
  try {
    const id = await redeemCode(c, code, pending);
    user = await accountFor(id, org);
  } catch (e) {
    return fail(e instanceof SignInRefused ? e.message : `Couldn’t finish signing in with Tavoro: ${e instanceof Error ? e.message : "unknown error"}`);
  }
  await startSession(user.id);
  await audit(user, "auth.sign-in", { type: "user", id: user.id, label: user.email }, { via: "tavoro" });
  void syncTavoro().catch(() => {});
  return NextResponse.redirect(new URL(user.mustChangePassword ? "/" : pending.next, publicBase()));
}
