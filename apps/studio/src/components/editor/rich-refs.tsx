"use client";

import { createContext, useContext } from "react";

/** What rich-text fields need to link glossary terms and footnotes (provided by the course workspace). */
export interface RichRefs {
  glossary: { id: string; term: string }[];
  addTerm: (term: string, definition: string) => string | undefined;
  addFootnote: (text: string) => string | undefined;
}
export const RichRefsContext = createContext<RichRefs | null>(null);
export const useRichRefs = () => useContext(RichRefsContext);
