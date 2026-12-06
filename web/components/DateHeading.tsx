"use client";

import NumberFlow, { NumberFlowGroup } from "@number-flow/react";
import { useLayoutEffect, useRef, useState } from "react";

import { dateParts, formatLong } from "@/lib/dates";
import { gsap } from "@/lib/gsap";
import { DURATION, EASE, FLOW_TIMING } from "@/lib/motion";

import { Roll } from "./Roll";

const YEAR_FORMAT = { useGrouping: false } as const;

/**
 * The large date at the top of the page. While the dial moves it previews the
 * day under the marker. The day and year are NumberFlows in one group; the
 * ordinal and month are text that rolls with the same timing and direction,
 * and every part glides to its new place when widths change (FLIP, transforms
 * only), so the date moves as one mechanism.
 */
export function DateHeading({ date, reducedMotion }: { date: string | null; reducedMotion: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const prev = useRef(date);
  const lefts = useRef(new Map<string, number>());

  // Direction of travel decides which way digits and words roll (derived during render).
  const [seen, setSeen] = useState<{ date: string | null; trend: 1 | -1 }>({ date, trend: 1 });
  let dir = seen.trend;
  if (seen.date !== date) {
    dir = seen.date && date ? (date > seen.date ? 1 : -1) : seen.trend;
    setSeen({ date, trend: dir });
  }

  const measure = () => {
    const root = ref.current;
    if (!root) return;
    const map = new Map<string, number>();
    root.querySelectorAll<HTMLElement>("[data-part]").forEach((el) => map.set(el.dataset.part!, el.offsetLeft));
    lefts.current = map;
  };

  useLayoutEffect(() => {
    const root = ref.current;
    const before = prev.current;
    prev.current = date;
    if (!root) return;
    const old = lefts.current;
    const a = before ? dateParts(before) : null;
    const b = date ? dateParts(date) : null;
    root.querySelectorAll<HTMLElement>("[data-part]").forEach((el) => {
      const key = el.dataset.part!;
      const was = old.get(key);
      const now = el.offsetLeft; // layout position, unaffected by running transforms
      if (was === undefined || reducedMotion || before === date) return;
      // A NumberFlow whose value changed compensates its own displacement.
      if ((key === "day" && a?.day !== b?.day) || (key === "year" && a?.year !== b?.year)) return;
      const dx = was - now;
      if (Math.abs(dx) < 0.25) return;
      const x = (gsap.getProperty(el, "x") as number) + dx;
      gsap.fromTo(el, { x }, { x: 0, duration: DURATION, ease: EASE, overwrite: true });
    });
    measure();
  }, [date, reducedMotion]);

  // Web fonts and viewport changes move the parts without a date change: re-measure.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => ro.disconnect();
  }, []);

  if (!date) {
    return (
      <p className="date-heading" ref={ref}>
        <span className="dh-part dh-empty">An unwritten day</span>
      </p>
    );
  }
  const p = dateParts(date);
  return (
    <p className="date-heading" ref={ref}>
      <span className="sr-only">{formatLong(date)}</span>
      <time dateTime={date} aria-hidden="true">
        <NumberFlowGroup>
          <span className="dh-part dh-day" data-part="day">
            <NumberFlow value={p.day} trend={dir} respectMotionPreference {...FLOW_TIMING} />
          </span>
          <span className="dh-part dh-ord" data-part="ord">
            <Roll text={p.suffix} trend={dir} reducedMotion={reducedMotion} />
          </span>
          <span className="dh-part dh-of" data-part="of">
            of
          </span>
          <span className="dh-part dh-month" data-part="month">
            <Roll text={`${p.month},`} trend={dir} reducedMotion={reducedMotion} />
          </span>
          <span className="dh-part dh-year" data-part="year">
            <NumberFlow value={p.year} format={YEAR_FORMAT} trend={dir} respectMotionPreference {...FLOW_TIMING} />
          </span>
        </NumberFlowGroup>
      </time>
    </p>
  );
}
