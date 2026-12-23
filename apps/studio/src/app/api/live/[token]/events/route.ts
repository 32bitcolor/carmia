import { livePost, livePreflight } from "@/lib/learner-posts";
import { recordLiveEvent } from "@/lib/live-packages";

/** Anonymous progress ({session, status, progress, score}). */
export const POST = livePost("events", 2000, recordLiveEvent);
export const OPTIONS = livePreflight;
