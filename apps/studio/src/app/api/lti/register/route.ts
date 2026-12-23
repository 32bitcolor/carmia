import { dynamicRegister } from "@/lib/lti";
import { LTI_HEADERS, ltiError } from "@/lib/lti-pages";
import { errorText } from "@/lib/error-text";

/**
 * LTI Dynamic Registration: an LMS admin pastes Carmia's registration link into their LMS, which opens it with
 * its configuration URL. We register with the LMS, remember it, and tell the LMS's window we're done.
 */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const token = p.get("token");
  const cfg = p.get("openid_configuration");
  if (!token) return ltiError("This registration link is incomplete. Copy it again from Carmia (Admin → LMS connections).");
  if (!cfg) return ltiError("Paste this link into your LMS's tool registration (LTI Advantage dynamic registration), not into a browser.");
  try {
    const row = await dynamicRegister(token, cfg, p.get("registration_token") ?? undefined);
    const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
    return new Response(
      `<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>Carmia connected</title><style>body{font:1rem/1.5 system-ui,sans-serif;margin:2rem}</style></head><body><h1>Carmia is connected</h1><p>${esc(row.name)} can now add Carmia courses. You can close this window.</p><script>(window.opener || window.parent).postMessage({ subject: "org.imsglobal.lti.close" }, "*");</script></body></html>`,
      { headers: { ...LTI_HEADERS, "content-security-policy": "frame-ancestors *; script-src 'unsafe-inline'" } },
    );
  } catch (e) {
    return ltiError(errorText(e));
  }
}
