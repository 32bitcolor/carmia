import { deepLinkResponse } from "@/lib/lti";
import { autoPost, ltiError } from "@/lib/lti-pages";
import { errorText } from "@/lib/error-text";

/** The instructor picked a course: post the signed deep-linking response back to the LMS. */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const ctx = form?.get("ctx");
  const pkg = form?.get("package");
  if (typeof ctx !== "string") return ltiError("This page has expired. Start again from your LMS.");
  try {
    const r = await deepLinkResponse(ctx, typeof pkg === "string" && pkg ? pkg : null);
    return autoPost(r.returnUrl, { JWT: r.jwt }, "Add course");
  } catch (e) {
    return ltiError(errorText(e));
  }
}
