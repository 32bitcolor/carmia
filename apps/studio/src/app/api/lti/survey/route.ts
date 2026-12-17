import { recordLtiSurvey } from "@/lib/lti";

/** Survey answers from a learner's LTI launch (credential: the signed session token in the body). */
export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > 200_000) return new Response(null, { status: 413 });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const r = await recordLtiSurvey(body).catch((e) => (console.error("LTI survey failed", e), { status: 500 }));
  return new Response(null, { status: r.status });
}
