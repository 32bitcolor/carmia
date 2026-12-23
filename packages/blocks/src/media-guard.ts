import { useEffect, type RefObject } from "react";

/**
 * Rise's "disable forward seeking": learners can replay and go back, but can't jump past the
 * furthest point they've reached. Works on any <audio>/<video> (native controls included):
 * a seek beyond the furthest point snaps back to it.
 */
export function useNoSkip(ref: RefObject<HTMLMediaElement | null>, enabled: boolean | undefined) {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    let furthest = el.currentTime;
    const onTime = () => {
      if (!el.seeking && el.currentTime > furthest && el.currentTime - furthest < 1.5) furthest = el.currentTime;
    };
    const onSeeking = () => {
      if (el.currentTime > furthest + 0.25) el.currentTime = furthest;
    };
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("seeking", onSeeking);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("seeking", onSeeking);
    };
  }, [ref, enabled]);
}

/**
 * Tells a Continue below that this was played to the end. One that can't play counts too: a broken file mustn't
 * lock the lesson.
 */
export function useFinish(ref: RefObject<HTMLMediaElement | null>, done: () => void, enabled: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    // A failed <source> says so on itself, and that doesn't bubble.
    el.addEventListener("ended", done);
    el.addEventListener("error", done, true);
    return () => {
      el.removeEventListener("ended", done);
      el.removeEventListener("error", done, true);
    };
  }); // done is new each time; adding and removing listeners is cheap
}

const KEY = "cf-media-pos:";

/**
 * Uploaded videos resume where the learner paused (Rise, Mar 2026). Positions are kept per
 * device in localStorage, keyed by block id; a video that was finished starts again.
 */
export function useResumePosition(ref: RefObject<HTMLMediaElement | null>, id: string, enabled = true) {
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    let store: Storage | null = null;
    try {
      store = window.localStorage;
    } catch {
      return;
    }
    const saved = Number(store?.getItem(KEY + id) ?? 0);
    const restore = () => {
      if (saved > 2 && Number.isFinite(el.duration) && saved < el.duration - 2) el.currentTime = saved;
    };
    if (el.readyState >= 1) restore();
    else el.addEventListener("loadedmetadata", restore, { once: true });
    const save = () => {
      try {
        if (el.ended) store?.removeItem(KEY + id);
        else store?.setItem(KEY + id, String(Math.floor(el.currentTime)));
      } catch {
        /* storage full or blocked: resuming is a nicety */
      }
    };
    el.addEventListener("pause", save);
    el.addEventListener("ended", save);
    return () => {
      el.removeEventListener("pause", save);
      el.removeEventListener("ended", save);
      el.removeEventListener("loadedmetadata", restore);
    };
  }, [ref, id, enabled]);
}
