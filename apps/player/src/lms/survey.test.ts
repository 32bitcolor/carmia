import { describe, expect, it } from "vitest";
import { scormSurveyInteraction, xapiSurveyStatement } from "./survey.ts";

const choices = [
  { id: "a", text: "Examples" },
  { id: "b", text: "Videos" },
];

describe("survey interactions", () => {
  it("reports scales as likert, and 10-point answers as fill-in on SCORM 1.2 (one-character likert)", () => {
    expect(scormSurveyInteraction({ questionId: "q1", kind: "scale", prompt: "Useful?", value: 4 }, "sv", true)).toMatchObject({ type: "likert", response: "4" });
    expect(scormSurveyInteraction({ questionId: "q1", kind: "scale", prompt: "Useful?", value: 10 }, "sv", true)).toMatchObject({ type: "fill-in", response: "10" });
    expect(scormSurveyInteraction({ questionId: "q1", kind: "scale", prompt: "Useful?", value: 10 }, "sv", false)).toMatchObject({ type: "likert", response: "10" });
  });
  it("uses letters for choices in each version's list format", () => {
    expect(scormSurveyInteraction({ questionId: "q", kind: "multi", prompt: "", value: ["a", "b"], choices }, "sv", true).response).toBe("a,b");
    expect(scormSurveyInteraction({ questionId: "q", kind: "multi", prompt: "", value: ["a", "b"], choices }, "sv", false).response).toBe("a[,]b");
    expect(scormSurveyInteraction({ questionId: "q", kind: "choice", prompt: "", value: "b", choices }, "sv", false)).toMatchObject({ type: "choice", response: "b" });
  });
  it("keeps free text within the data-model limits", () => {
    const long = "x".repeat(6000);
    expect(scormSurveyInteraction({ questionId: "q", kind: "long", prompt: "", value: long }, "sv", true)).toMatchObject({ type: "fill-in" });
    expect(scormSurveyInteraction({ questionId: "q", kind: "long", prompt: "", value: long }, "sv", true).response).toHaveLength(255);
    expect(scormSurveyInteraction({ questionId: "q", kind: "long", prompt: "", value: long }, "sv", false)).toMatchObject({ type: "long-fill-in" });
    expect(scormSurveyInteraction({ questionId: "q", kind: "long", prompt: "", value: long }, "sv", false).response).toHaveLength(4000);
  });
  it("makes valid interaction ids", () => {
    expect(scormSurveyInteraction({ questionId: "q 1", kind: "short", prompt: "", value: "hi" }, "b:1", false).id).toBe("survey_b_1_q_1");
  });
  it("xAPI: an unscored cmi.interaction with the raw response", () => {
    const s = xapiSurveyStatement({ questionId: "q", kind: "multi", prompt: "What helped?", value: ["a", "b"], choices }, "https://x/course");
    expect(s.result).toEqual({ response: "a[,]b" });
    expect(s.object.definition).toMatchObject({ interactionType: "choice", choices: [{ id: "a" }, { id: "b" }] });
    expect(s.result).not.toHaveProperty("success");
  });
});
