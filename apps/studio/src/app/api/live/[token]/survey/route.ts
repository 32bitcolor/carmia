import { livePost, livePreflight } from "@/lib/learner-posts";
import { recordSurveyResponse } from "@/lib/live-packages";

/** Anonymous survey answers ({session, blockId, responses}). */
export const POST = livePost("survey", 200_000, recordSurveyResponse);
export const OPTIONS = livePreflight;
