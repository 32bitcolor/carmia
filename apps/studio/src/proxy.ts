import { NextResponse, type NextRequest } from "next/server";

// Cheap gate: no session cookie → sign in. Real verification happens in the
// pages and actions (currentUser/requireUser), never only here.
const PUBLIC = ["/login", "/setup", "/api/health", "/review/", "/api/review/"];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();
  // Signed export links (from the MCP export_course tool) are verified by the route itself.
  if (/^\/api\/courses\/[^/]+\/export$/.test(pathname) && req.nextUrl.searchParams.has("sig")) return NextResponse.next();
  if (!req.cookies.has("cf_session")) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/|favicon|icon|fonts/|golden/|assets/|api/assets|api/brand/import|mcp|oauth|\\.well-known|demo/).*)"] };
