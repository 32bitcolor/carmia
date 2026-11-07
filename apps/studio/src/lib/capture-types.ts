/** Screen-capture types shared by the server (lib/capture.ts) and the studio UI. */
export type CaptureStep = { action: "goto" | "click" | "fill" | "select" | "press" | "hover" | "scroll" | "wait"; target?: string; value?: string; ms?: number };
export type Highlight = { target: string; label?: string; numbered?: boolean; color?: string };
export interface RecipeInput {
  name: string;
  url: string;
  steps?: CaptureStep[];
  width?: number;
  height?: number;
  scale?: number;
  crop?: string | null;
  highlights?: Highlight[];
  redactions?: string[];
  ignore?: string[];
  /** CSS selectors hidden in this screenshot (temporary messaging the profile's cleanup misses). */
  hide?: string[];
  alt?: string;
}
