import { ltiPost } from "@/lib/learner-posts";
import { recordLtiEvent } from "@/lib/lti";

/** Progress from a learner's LTI launch: saves their place and sends their grade to the LMS. */
export const POST = ltiPost("events", 250_000, recordLtiEvent);
