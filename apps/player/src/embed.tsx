import type { Course } from "@carmia/schema";
import { CommentContext, type CommentBridge } from "@carmia/blocks";
import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { CodeFrames } from "./code-frame.tsx";
import type { Tracker as TrackerT } from "./lms/tracker.ts";

const params = new URLSearchParams(location.search);

/**
 * Review mode (`?comments`): comment pins on every block. The review page owns the
 * comments; we show counts it sends, and report clicks and lesson changes back.
 */
function ReviewPins({ course, children }: { course: Course; children: ReactNode }) {
  const [state, setState] = useState<Pick<CommentBridge, "counts" | "active">>({ counts: {} });
  useEffect(() => {
    const lessonOf = (blockId: string) => course.lessons.find((l) => l.blocks.some((b) => b.id === blockId))?.id;
    const route = () => window.parent.postMessage({ type: "cf:route", lessonId: location.hash.match(/^#\/lesson\/(.+)$/)?.[1] ?? null }, location.origin);
    const on = (e: MessageEvent) => {
      if (e.origin !== location.origin) return;
      if (e.data?.type === "cf:comments") setState({ counts: e.data.counts ?? {}, active: e.data.active ?? undefined });
      if (e.data?.type === "cf:focus" && e.data.blockId) {
        const lesson = lessonOf(e.data.blockId);
        if (lesson && !location.hash.endsWith(`/${lesson}`)) location.hash = `#/lesson/${lesson}`;
        const scroll = (n = 0) => {
          const el = document.getElementById(`block-${e.data.blockId}`);
          if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
          else if (n < 20) setTimeout(() => scroll(n + 1), 100);
        };
        scroll();
      }
    };
    window.addEventListener("message", on);
    window.addEventListener("hashchange", route);
    route();
    return () => {
      window.removeEventListener("message", on);
      window.removeEventListener("hashchange", route);
    };
  }, [course]);
  const bridge: CommentBridge = {
    ...state,
    onComment: (blockId) => window.parent.postMessage({ type: "cf:comment", blockId, lessonId: course.lessons.find((l) => l.blocks.some((b) => b.id === blockId))?.id }, location.origin),
  };
  return <CommentContext.Provider value={bridge}>{children}</CommentContext.Provider>;
}

/**
 * Embed mode (`?embed`): the studio's live preview. The parent window posts the
 * current course on every change; only same-origin messages are accepted.
 */
/** The studio preview starts fresh each time it opens. */
const trackers = new Map<string, TrackerT>();
let tracker: (c: Course) => TrackerT;

export async function embed() {
  const { Tracker, localAdapter } = await import("./lms/tracker.ts");
  tracker = (c) => {
    // One per course for the life of the preview (edits arrive many times a second; progress persists across them).
    let t = trackers.get(c.id);
    if (!t) trackers.set(c.id, (t = new Tracker(c, localAdapter(`preview:${c.id}`), { state: null, mode: "normal" })));
    return t;
  };
  const [{ Course }, { prepareThemes, courseBackgrounds }] = await Promise.all([import("@carmia/schema"), import("@carmia/design")]);
  const root = createRoot(document.getElementById("root")!);
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.data?.type !== "cf:course") return;
    const parsed = Course.safeParse(e.data.course);
    if (!parsed.success) return;
    document.title = parsed.data.title;
    if (params.has("print")) {
      void import("./Print.tsx").then(({ PrintCourse }) => root.render(<CodeFrames><PrintCourse course={parsed.data} themes={prepareThemes(parsed.data.theme, courseBackgrounds(parsed.data))} /></CodeFrames>));
      return;
    }
    const app = <App course={parsed.data} themes={prepareThemes(parsed.data.theme, courseBackgrounds(parsed.data))} tracker={tracker(parsed.data)} />;
    root.render(<StrictMode><CodeFrames>{params.has("comments") ? <ReviewPins course={parsed.data}>{app}</ReviewPins> : app}</CodeFrames></StrictMode>);
  });
  // The studio preview is a frame; a Training Deck's presenter window (opened from it) asks its opener instead.
  const host = window.parent !== window ? window.parent : window.opener;
  host?.postMessage({ type: "cf:ready" }, location.origin);
}

