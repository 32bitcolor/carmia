"use client";

/**
 * A value that only changes once the pointer is released. Selecting a block happens on pointer down; if that opened
 * the Settings panel at once, the canvas (or a deck's slide) would narrow under the pointer and the click would miss
 * the control it started on, such as a block's "+" or toolbar button. The panel waits for the release instead.
 */
import { useEffect, useRef, useState } from "react";

export function useSettled<T>(value: T): T {
  const [settled, setSettled] = useState(value);
  const down = useRef(false);
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const press = () => (down.current = true);
    // After the click that ends this press has been dispatched to what was under the pointer.
    const release = () => {
      down.current = false;
      clearTimeout(timer);
      timer = setTimeout(() => setSettled(latest.current), 0);
    };
    addEventListener("pointerdown", press, true);
    addEventListener("pointerup", release, true);
    addEventListener("pointercancel", release, true);
    return () => {
      clearTimeout(timer);
      removeEventListener("pointerdown", press, true);
      removeEventListener("pointerup", release, true);
      removeEventListener("pointercancel", release, true);
    };
  }, []);
  useEffect(() => {
    if (!down.current) setSettled(value);
  }, [value]);
  return settled;
}
