"use client";

import { useLayoutEffect, useRef } from "react";

import { gsap } from "@/lib/gsap";
import { DURATION, EASE } from "@/lib/motion";

/**
 * Text that rolls like a NumberFlow digit: the old word slides out and the new
 * one slides in, upward when moving forward in time and downward when moving
 * back. Same duration and easing as NumberFlow; transform and opacity only.
 */
export function Roll({ text, trend, reducedMotion }: { text: string; trend: 1 | -1; reducedMotion: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(text);

  useLayoutEffect(() => {
    const el = ref.current;
    const old = prev.current;
    prev.current = text;
    if (!el || old === text || reducedMotion) return;
    const out = document.createElement("span");
    out.className = "roll-out";
    out.setAttribute("aria-hidden", "true");
    out.textContent = old;
    el.parentElement?.appendChild(out);
    // The old word clears quickly and the new one starts a beat later, so neither
    // overlaps neighbours that are still gliding to their new places.
    gsap.fromTo(
      out,
      { yPercent: 0, opacity: 1 },
      { yPercent: -45 * trend, opacity: 0, duration: 0.2, ease: "power2.out", onComplete: () => out.remove() },
    );
    gsap.fromTo(
      el,
      { yPercent: 70 * trend, opacity: 0 },
      { yPercent: 0, opacity: 1, duration: DURATION, delay: 0.08, ease: EASE, overwrite: true },
    );
  }, [text, trend, reducedMotion]);

  return (
    <span ref={ref} className="roll">
      {text}
    </span>
  );
}
