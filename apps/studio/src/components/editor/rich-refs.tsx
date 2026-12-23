"use client";

import type { FontFace } from "@carmia/schema";
import { createContext, useContext } from "react";

/** What rich-text fields need to link glossary terms and footnotes (provided by the course workspace). */
export interface RichRefs {
  glossary: { id: string; term: string }[];
  /** For "Link to lesson" (#lesson:<id> links). */
  lessons: { id: string; title: string }[];
  addTerm: (term: string, definition: string) => string | undefined;
  addFootnote: (text: string) => string | undefined;
  /** Put a font's files in the course, for words that use it. Null: the brand kit's fonts are locked. */
  addFonts: ((faces: FontFace[]) => void) | null;
}
export const RichRefsContext = createContext<RichRefs | null>(null);
export const useRichRefs = () => useContext(RichRefsContext);
