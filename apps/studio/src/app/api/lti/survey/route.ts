import { ltiPost } from "@/lib/learner-posts";
import { recordLtiSurvey } from "@/lib/lti";

/** Survey answers from a learner's LTI launch. */
export const POST = ltiPost("survey", 200_000, recordLtiSurvey);
