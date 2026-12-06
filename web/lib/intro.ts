"use client";

import { gsap, SplitText } from "./gsap";
import { EASE } from "./motion";

/**
 * The first-load intro (≈1.2 s, once per browser session). An inline script in
 * the layout marks <html data-intro="pending"> before first paint, so the
 * server-rendered page waits hidden instead of flashing; the intro then builds
 * the page from the dial up and marks it "done". Reduced motion, a repeat
 * visit in the same session or a slow hydration (3 s) skip it.
 */

/** Fired when the intro reveals the day's numbers, so they can count up in step. */
export const INTRO_REVEAL = "hh:intro-reveal";

export function introPending(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.intro === "pending";
}

export function onIntroReveal(cb: () => void): () => void {
  window.addEventListener(INTRO_REVEAL, cb);
  return () => window.removeEventListener(INTRO_REVEAL, cb);
}

/** Split an element into masked lines for a reveal. The caller reverts it when the reveal ends. */
export function splitLines(el: HTMLElement): SplitText {
  return SplitText.create(el, { type: "lines", mask: "lines", linesClass: "split-line", aria: "auto" });
}

export type IntroTarget = { intro: (tl: gsap.core.Timeline, at: number) => void };

export function playIntro(dial: IntroTarget | null): gsap.core.Timeline {
  const html = document.documentElement;
  const $ = (s: string) => gsap.utils.toArray<HTMLElement>(s);
  const splits: SplitText[] = [];
  const lines = (sel: string) =>
    $(sel).flatMap((el) => {
      const s = splitLines(el);
      splits.push(s);
      return s.lines as HTMLElement[];
    });

  const parts = $(".date-heading .dh-part");
  const chrome = $(".topbar, .colophon");
  const meta = $(".day-meta, .day-scale, .day-tags");
  const rule = $(".day-rule");
  const title = lines(".day-title");
  const dek = lines(".day-dek");
  const essay = $(".day-inner .essay > p");
  const plain = [...parts, ...chrome, ...meta, ...rule, ...essay];

  const tl = gsap.timeline({
    defaults: { ease: EASE },
    onComplete: () => {
      splits.forEach((s) => s.revert());
      gsap.set(plain, { clearProps: "transform,opacity,visibility" });
      html.dataset.intro = "done";
    },
  });

  dial?.intro(tl, 0);
  tl.fromTo(parts, { autoAlpha: 0, yPercent: 38 }, { autoAlpha: 1, yPercent: 0, duration: 0.9, stagger: 0.055 }, 0.1);
  tl.fromTo(meta, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.7, stagger: 0.06 }, 0.3);
  tl.call(() => window.dispatchEvent(new Event(INTRO_REVEAL)), [], 0.36);
  tl.fromTo(title, { yPercent: 120 }, { yPercent: 0, duration: 0.85, stagger: 0.08 }, 0.38);
  tl.fromTo(dek, { yPercent: 120 }, { yPercent: 0, duration: 0.8, stagger: 0.06 }, 0.5);
  tl.fromTo(rule, { autoAlpha: 0, scaleX: 0 }, { autoAlpha: 1, scaleX: 1, duration: 0.8 }, 0.62);
  tl.fromTo(
    essay,
    { autoAlpha: 0, y: 14 },
    { autoAlpha: 1, y: 0, duration: 0.8, stagger: (i: number) => Math.min(i, 3) * 0.07 },
    0.6,
  );
  tl.fromTo(chrome, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6, ease: "power2.out" }, 0.75);

  // Every from-state is applied above, so the page can stop hiding itself.
  html.dataset.intro = "running";
  return tl;
}
