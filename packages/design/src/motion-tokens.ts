import type { MotionPersonality } from "@courseforge/schema";

export interface MotionTokens {
  personality: MotionPersonality;
  /** Seconds. */
  durationBase: number;
  distance: number;
  ease: [number, number, number, number];
  /** Seconds between staggered children. */
  stagger: number;
  spring: { stiffness: number; damping: number };
  blur: number;
}

export const MOTION: Record<MotionPersonality, MotionTokens> = {
  calm: {
    personality: "calm",
    durationBase: 0.6,
    distance: 16,
    ease: [0.22, 0.61, 0.36, 1],
    stagger: 0.08,
    spring: { stiffness: 170, damping: 26 },
    blur: 0,
  },
  crisp: {
    personality: "crisp",
    durationBase: 0.42,
    distance: 24,
    ease: [0.2, 0.8, 0.2, 1],
    stagger: 0.055,
    spring: { stiffness: 300, damping: 30 },
    blur: 0,
  },
  playful: {
    personality: "playful",
    durationBase: 0.48,
    distance: 32,
    ease: [0.34, 1.4, 0.64, 1],
    stagger: 0.07,
    spring: { stiffness: 260, damping: 18 },
    blur: 0,
  },
  cinematic: {
    personality: "cinematic",
    durationBase: 0.8,
    distance: 48,
    ease: [0.16, 1, 0.3, 1],
    stagger: 0.11,
    spring: { stiffness: 120, damping: 22 },
    blur: 8,
  },
};
