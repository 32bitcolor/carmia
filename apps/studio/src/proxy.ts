import { NextResponse, type NextRequest } from "next/server";
import { isPage, pagePolicy } from "@/lib/page-policy";

// Cheap gate: no session cookie → sign in. Real verification happens in the
// pages and actions (currentUser/requireUser), never only here.
const PUBLIC = ["/api/lti/", "/login", "/setup", "/api/health", "/review/", "/api/review/", "/api/file-review/", "/api/live/", "/help", "/api/internal/", "/forgot", "/reset/", "/s/", "/join", "/api/join/", "/auth/sso/", "/e2e/", "/oauth/authorize"];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname.startsWith(p))) return pass(req);
  // Signed export links (from the MCP export_course tool) are verified by the route itself.
  if (/^\/api\/courses\/[^/]+\/(export|live\/[^/]+)$/.test(pathname) && req.nextUrl.searchParams.has("sig")) return NextResponse.next();
  if (!req.cookies.has("cf_session")) return NextResponse.redirect(new URL("/login", req.url));
  return pass(req);
}

/** On to the page, with its path (e.g. to send a member who must change their password to their account page) and its policy. */
function pass(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const h = new Headers(req.headers);
  h.set("x-cf-path", pathname);
  if (!isPage(pathname)) return NextResponse.next({ request: { headers: h } });
  const policy = pagePolicy(btoa(crypto.randomUUID()));
  h.set("content-security-policy", policy);
  const res = NextResponse.next({ request: { headers: h } });
  res.headers.set("content-security-policy", policy);
  // no-transform: proxies leave the page as it is. Cloudflare would rewrite email addresses, which breaks the page's
  // start, and add a script to undo it that the policy stops.
  res.headers.set("cache-control", "private, no-cache, no-store, max-age=0, must-revalidate, no-transform");
  return res;
}

export const config = { matcher: ["/((?!_next/|favicon|icon|fonts/|golden/|assets/|storyline/|api/assets|api/storyline|api/brand/import|api/fonts|api/import|api/sources|api/file-reviews|api/captures|pdf\\.worker\\.min\\.mjs|code-frame\\.html|mcp|oauth/(?!authorize)|scim|\\.well-known|demo/|downloads/).*)"] };
