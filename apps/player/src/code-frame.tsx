import { CodeFrameContext } from "@carmia/blocks";
import type { ReactNode } from "react";

/**
 * A Carmia server's own pages (/demo and share links) have a content security policy, which a code block's frame made
 * from text would inherit and be stopped by. Those pages name the address of a page that runs the code instead
 * (deploy/nginx.conf, live-loader.ts); exported courses and LMS packages have neither.
 */
export function CodeFrames({ children }: { children: ReactNode }) {
  return <CodeFrameContext.Provider value={document.querySelector<HTMLMetaElement>('meta[name="cf-code-frame"]')?.content || null}>{children}</CodeFrameContext.Provider>;
}
