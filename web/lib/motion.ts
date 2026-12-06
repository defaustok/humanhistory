/**
 * One motion vocabulary for the whole page, so GSAP tweens and NumberFlow
 * read as a single mechanism. Only transform and opacity are ever animated.
 */

/** GSAP ease for every transition. */
export const EASE = "expo.out";

/** CSS twin of expo.out, for NumberFlow (Web Animations API). */
export const EASE_CSS = "cubic-bezier(0.16, 1, 0.3, 1)";

/** Seconds. */
export const DURATION = 0.5;

export const FLOW_TIMING = {
  transformTiming: { duration: DURATION * 1000, easing: EASE_CSS },
  spinTiming: { duration: DURATION * 1000, easing: EASE_CSS },
  opacityTiming: { duration: 300, easing: "ease-out" },
} as const;
