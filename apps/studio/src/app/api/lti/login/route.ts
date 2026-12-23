import { loginRedirect } from "@/lib/lti";
import { ltiError } from "@/lib/lti-pages";
import { errorText } from "@/lib/error-text";

/** LTI 1.3 OIDC login initiation: the LMS sends the browser here (GET or form POST) before a launch. */
async function handle(params: URLSearchParams) {
  try {
    return new Response(null, { status: 302, headers: { location: await loginRedirect(params), "cache-control": "no-store" } });
  } catch (e) {
    return ltiError(errorText(e));
  }
}

export async function GET(req: Request) {
  return handle(new URL(req.url).searchParams);
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const p = new URLSearchParams(new URL(req.url).search);
  form?.forEach((v, k) => typeof v === "string" && p.set(k, v));
  return handle(p);
}
