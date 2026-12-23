import { NextResponse } from "next/server";
import { soleOrg } from "@/lib/org";
import { safeNext } from "@/lib/safe-next";
import { PENDING_COOKIE, beginSignIn, ssoConfig, ssoOrgBySlug } from "@/lib/sso";
import { PUBLIC_URL } from "@/lib/public-url";
import { errorText } from "@/lib/error-text";

// "Sign in with SSO", and the address an identity provider's app tile opens (JumpCloud's "Login URL").
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const next = safeNext(sp.get("next") ?? "/");
  const fail = (message: string) => NextResponse.redirect(new URL(`/login?sso_error=${encodeURIComponent(message)}&next=${encodeURIComponent(next)}`, PUBLIC_URL));
  // Which organization: its sign-in name (?org=acme, needed on a shared install), or the install's only one.
  const slug = sp.get("org");
  const sole = slug ? null : await soleOrg();
  const target = slug ? await ssoOrgBySlug(slug) : sole ? { id: sole.org.id, settings: sole.settings } : null;
  if (!target) return fail(slug ? "No organization with that sign-in name uses single sign-on. Check the name with your organization’s owner." : "Enter your organization’s sign-in name to continue.");
  const c = ssoConfig(target.settings);
  if (!c) return fail("Single sign-on isn’t set up here.");
  try {
    const { url, cookie } = await beginSignIn(c, next, target.id);
    const res = NextResponse.redirect(url);
    res.cookies.set(PENDING_COOKIE, cookie, { httpOnly: true, sameSite: "lax", secure: PUBLIC_URL.startsWith("https:"), path: "/auth/sso", maxAge: 15 * 60 });
    return res;
  } catch (e) {
    return fail(errorText(e, "Couldn’t reach the sign-in provider."));
  }
}
