import { messageType, startDeepLink, startLearnerLaunch, verifyLaunch } from "@/lib/lti";
import { PUBLIC_URL } from "@/lib/public-url";
import { LTI_HEADERS, ltiError, pickerPage } from "@/lib/lti-pages";
import { loaderHtml } from "@/lib/live-loader";
import { errorText } from "@/lib/error-text";

/**
 * The LMS posts the signed launch here (id_token + state). A learner's launch opens the course; an instructor
 * adding Carmia to their course (deep linking) gets the course picker.
 */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const idToken = form?.get("id_token");
  const state = form?.get("state");
  if (typeof idToken !== "string" || typeof state !== "string") {
    const err = form?.get("error_description") ?? form?.get("error");
    return ltiError(typeof err === "string" ? `The LMS said: ${err}` : "This isn't an LTI launch.");
  }
  try {
    const { platform, claims } = await verifyLaunch(idToken, state);
    const type = messageType(claims);
    if (type === "LtiDeepLinkingRequest") {
      const { token, packages } = await startDeepLink(platform, claims);
      return pickerPage(token, packages);
    }
    if (type !== "LtiResourceLinkRequest") return ltiError(`Carmia can't handle a ${type || "message of unknown type"}.`);
    const l = await startLearnerLaunch(platform, claims);
    const html = loaderHtml({ title: l.title, token: l.packageToken, kind: "LTI", config: { standard: "lti", activityId: "", live: true, events: `${PUBLIC_URL}/api/lti/events`, lti: l.sessionToken, state: l.state ?? null } });
    return new Response(html, { headers: { ...LTI_HEADERS, "content-security-policy": "frame-ancestors *" } });
  } catch (e) {
    return ltiError(errorText(e));
  }
}
