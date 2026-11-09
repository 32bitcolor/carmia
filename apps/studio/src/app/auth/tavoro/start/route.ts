import { NextResponse } from "next/server";
import { orgSettings } from "@/lib/org";
import { authorizeUrl, newPending, publicBase, tavoroConfig } from "@/lib/tavoro";
import { PENDING_COOKIE, safeNext, sealPending } from "../pending";

// Start "Sign in with Tavoro" (docs/TAVORO.md). Tavoro's sidebar links here too, so a
// person already signed in to Tavoro lands in CourseForge without typing anything.
export async function GET(req: Request) {
  const next = safeNext(new URL(req.url).searchParams.get("next"));
  const c = tavoroConfig(await orgSettings());
  if (!c) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, publicBase()));
  const p = newPending(next);
  const res = NextResponse.redirect(authorizeUrl(c, p));
  res.cookies.set(PENDING_COOKIE, await sealPending(p), { httpOnly: true, sameSite: "lax", secure: publicBase().startsWith("https:"), path: "/auth/tavoro", maxAge: 600 });
  return res;
}
