import type { MotionTokens } from "@courseforge/design";
import { LazyMotion, MotionConfig, animate, m, useInView, useReducedMotion, type Transition, type Variants } from "motion/react";

/**
 * Components are the lightweight `m` and the animation engine (including layout
 * animation) loads right after the first render, inside MotionProvider: it stays
 * out of the player's initial JS. Every block renders inside a MotionProvider.
 */
const loadFeatures = () => import("./features.ts").then((r) => r.default);
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ElementType, type ReactNode } from "react";

export type EntranceName =
  | "auto" | "none" | "fade" | "rise" | "slide-left" | "slide-right" | "scale" | "blur" | "reveal" | "zoom-out";
export type StaggerName = "auto" | "none" | "sequence" | "cascade";

interface MotionCtx {
  tokens: MotionTokens;
  reduced: boolean;
  /** Print/PDF: everything is shown in its final state, nothing animates. */
  still: boolean;
  /** Schedules entrances so blocks entering together play in document order. */
  queue: { last: number };
}

const Ctx = createContext<MotionCtx | null>(null);

export function useMotionTokens(): MotionCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("MotionProvider missing");
  return c;
}

/**
 * Provides motion tokens to every block. `learnerReduce` is the player's own
 * "Reduce motion" toggle; the OS preference is always honoured as well.
 */
export function MotionProvider({ tokens, learnerReduce = false, still = false, children }: { tokens: MotionTokens; learnerReduce?: boolean; still?: boolean; children: ReactNode }) {
  const os = useReducedMotion() ?? false;
  const reduced = os || learnerReduce || still;
  const queue = useRef({ last: 0 }).current;
  const value = useMemo(() => ({ tokens, reduced, still, queue }), [tokens, reduced, still, queue]);
  return (
    <Ctx.Provider value={value}>
      <LazyMotion features={loadFeatures}>
        <MotionConfig reducedMotion={reduced ? "always" : "never"} transition={{ ease: tokens.ease, duration: tokens.durationBase }}>
          {children}
        </MotionConfig>
      </LazyMotion>
    </Ctx.Provider>
  );
}

const REDUCED: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.15, ease: "linear" } },
};

export function entranceVariants(name: EntranceName, t: MotionTokens, reduced: boolean): Variants {
  if (name === "none") return { hidden: {}, visible: {} };
  if (reduced) return REDUCED;
  const d = t.distance;
  const tr: Transition = { duration: t.durationBase, ease: t.ease };
  const base = (hidden: Record<string, unknown>, visible: Record<string, unknown> = {}): Variants => ({
    hidden: { opacity: 0, ...hidden },
    visible: { opacity: 1, x: 0, y: 0, scale: 1, filter: "blur(0px)", ...visible, transition: tr },
  });
  switch (name) {
    case "fade":
      return base({});
    case "slide-left":
      return base({ x: d });
    case "slide-right":
      return base({ x: -d });
    case "scale":
      return base({ scale: 0.96 });
    case "blur":
      return base({ y: d * 0.4, filter: `blur(${t.blur || 10}px)` });
    case "reveal":
      return {
        hidden: { opacity: 0, clipPath: "inset(0 0 100% 0)" },
        visible: { opacity: 1, clipPath: "inset(0 0 0% 0)", transition: { ...tr, duration: t.durationBase * 1.4 } },
      };
    case "zoom-out":
      return base({ scale: 1.06 }, { transition: { ...tr, duration: t.durationBase * 1.6 } });
    case "auto":
    case "rise":
    default:
      return t.blur ? base({ y: d, filter: `blur(${t.blur}px)` }) : base({ y: d });
  }
}

export function childVariants(t: MotionTokens, reduced: boolean): Variants {
  if (reduced) return REDUCED;
  return {
    hidden: { opacity: 0, y: Math.round(t.distance * 0.6) },
    visible: { opacity: 1, y: 0, transition: { duration: t.durationBase, ease: t.ease } },
  };
}

/** Delay (s) so entrances triggered in the same instant play 60ms apart in document order. */
function nextDelay(queue: { last: number }): number {
  const now = performance.now() / 1000;
  const start = Math.max(now, queue.last + 0.06);
  queue.last = start;
  return start - now;
}

interface RevealProps {
  as?: ElementType;
  entrance?: EntranceName;
  stagger?: StaggerName;
  /** Default stagger when `stagger` is "auto". */
  staggerDefault?: Exclude<StaggerName, "auto">;
  /** Number of staggered children, so total stagger can be capped at 600ms. */
  count?: number;
  className?: string;
  children: ReactNode;
  [key: string]: unknown;
}

/**
 * Scroll entrance wrapper. Children wrapped in <RevealItem> stagger in after
 * the container. Plays once; never replays on re-scroll.
 */
export function Reveal({ as = "div", entrance = "auto", stagger = "auto", staggerDefault = "sequence", count, className, children, ...rest }: RevealProps) {
  const { tokens, reduced, still, queue } = useMotionTokens();
  const ref = useRef<HTMLDivElement>(null);
  const [delay, setDelay] = useState(0);
  const [go, setGo] = useState(still);

  // Observe the parent, not the animated element itself: Chromium treats an
  // element clipped to nothing (the "reveal" start state) as never intersecting.
  useEffect(() => {
    const el = ref.current?.parentElement ?? ref.current;
    if (!el || go) return;
    let done = false;
    const show = () => {
      if (done) return;
      done = true;
      io.disconnect();
      removeEventListener("scroll", onScroll);
      setDelay(nextDelay(queue));
      setGo(true);
    };
    // Already scrolled past counts as seen, so a fast jump (End key, anchor link) never leaves blocks above hidden.
    const past = () => el.getBoundingClientRect().bottom <= 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e) return;
        // Much taller than the viewport (a short LMS frame): 15% of it may never fit, so entering is enough.
        if (e.isIntersecting && (e.intersectionRatio >= 0.15 || e.boundingClientRect.height * 0.15 > innerHeight * 0.5)) show();
        else if (e.boundingClientRect.bottom <= 0) show();
      },
      // The huge top margin does the same as past() where it applies; browsers ignore rootMargin inside a
      // cross-origin frame (an LTI launch, an embedded share link), hence past() and the scroll check.
      { threshold: [0, 0.15], rootMargin: "100000px 0px -10% 0px" },
    );
    const onScroll = () => past() && show();
    io.observe(el);
    addEventListener("scroll", onScroll, { passive: true });
    if (past()) show();
    return () => {
      io.disconnect();
      removeEventListener("scroll", onScroll);
    };
  }, [go, queue]);

  const mode = stagger === "auto" ? staggerDefault : stagger;
  const v = entranceVariants(entrance, tokens, reduced);
  const each = reduced || mode === "none" ? 0 : mode === "cascade" ? tokens.stagger * 0.6 : tokens.stagger;
  const visible = v.visible as Record<string, unknown> & { transition?: Transition };
  const variants: Variants = {
    hidden: v.hidden!,
    visible: {
      ...visible,
      transition: { ...(visible.transition ?? {}), delay, delayChildren: delay + (reduced ? 0 : tokens.durationBase * 0.35), staggerChildren: count ? Math.min(each, 0.6 / count) : each },
    },
  };
  const M = useMemo(() => m.create(as as "div"), [as]);
  return (
    <M ref={ref} className={className} initial={still ? false : "hidden"} animate={go ? "visible" : "hidden"} variants={variants} {...rest}>
      {children}
    </M>
  );
}

export function RevealItem({ as = "div", className, children, ...rest }: { as?: ElementType; className?: string; children: ReactNode; [key: string]: unknown }) {
  const { tokens, reduced } = useMotionTokens();
  const M = useMemo(() => m.create(as as "div"), [as]);
  return (
    <M className={className} variants={childVariants(tokens, reduced)} {...rest}>
      {children}
    </M>
  );
}

/** Counts up to `value` once the element is in view. Shows the final value immediately under reduced motion. */
export function useCountUp(value: number, decimals = 0) {
  const { tokens, reduced } = useMotionTokens();
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  // (Under still/print, `reduced` is true, so the final value shows at once.)
  const [display, setDisplay] = useState(reduced ? value : 0);
  useEffect(() => {
    if (!inView) return;
    if (reduced) {
      setDisplay(value);
      return;
    }
    const controls = animate(0, value, {
      duration: tokens.durationBase * 2.6,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setDisplay(v),
    });
    return () => controls.stop();
  }, [inView, reduced, value, tokens.durationBase]);
  return { ref, text: display.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) };
}

export { m as motion, AnimatePresence, LayoutGroup } from "motion/react";
