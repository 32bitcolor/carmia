import { livePost, livePreflight } from "@/lib/learner-posts";
import { recordAnswers } from "@/lib/live-packages";

/** Anonymous knowledge-check and quiz answers ({session, answers}), batched. */
export const POST = livePost("answers", 200_000, recordAnswers);
export const OPTIONS = livePreflight;
