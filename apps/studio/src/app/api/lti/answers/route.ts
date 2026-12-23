import { ltiPost } from "@/lib/learner-posts";
import { recordLtiAnswers } from "@/lib/lti";

/** Knowledge-check and quiz answers from a learner's LTI launch. */
export const POST = ltiPost("answers", 200_000, recordLtiAnswers);
