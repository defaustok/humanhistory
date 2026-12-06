"use client";

import NumberFlow from "@number-flow/react";
import { useEffect, useId, useRef, useState } from "react";

import { dateParts, formatLong } from "@/lib/dates";
import { gsap, useGSAP } from "@/lib/gsap";
import { introPending, onIntroReveal, splitLines } from "@/lib/intro";
import { DURATION, EASE, FLOW_TIMING } from "@/lib/motion";
import type { Day } from "@/lib/types";

import { useChronicle } from "./Chronicle";
import { Essay } from "./Essay";

/**
 * A number that counts from the previous day's value to this day's (NumberFlow).
 * During the first-load intro it waits at zero and counts up when revealed.
 */
function useCount(value: number, from: number | null) {
  const [state, setState] = useState({ shown: from ?? value, animated: true });
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      setState(introPending() ? { shown: 0, animated: false } : { shown: value, animated: true }),
    );
    const off = onIntroReveal(() => setState({ shown: value, animated: true }));
    return () => {
      cancelAnimationFrame(id);
      off();
    };
  }, [value]);
  return state;
}

const METER_W = 199;
const METER_H = 9;
/** 100 fine ticks, one per point; every tenth is a major. One path per weight. */
const METER_TICKS = (() => {
  let minor = "";
  let major = "";
  for (let k = 0; k < 100; k++) {
    const x = k * 2 + 0.5;
    if ((k + 1) % 10 === 0) major += `M${x} 0V${METER_H}`;
    else minor += `M${x} 3.5V${METER_H}`;
  }
  return { minor, major };
})();

/**
 * The significance scale: 100 hairline ticks that fill in step with the
 * NumberFlow count (same duration and ease). The fill is a clip whose scale is
 * tweened, so only a transform moves. A quiet day is marked beside it.
 */
function Meter({ value, animated, quiet }: { value: number; animated: boolean; quiet: boolean }) {
  const clipId = `meter-${useId().replace(/:/g, "")}`;
  const clipRef = useRef<SVGRectElement>(null);
  const { reducedMotion } = useChronicle();
  const scale = Math.min(100, Math.max(0, value)) / 100;

  useGSAP(
    () => {
      const el = clipRef.current;
      if (!el) return;
      if (!animated || reducedMotion) gsap.set(el, { scaleX: scale, svgOrigin: "0 0" });
      else gsap.to(el, { scaleX: scale, svgOrigin: "0 0", duration: DURATION, ease: EASE, overwrite: true });
    },
    { dependencies: [scale, animated, reducedMotion] },
  );

  return (
    <div className={quiet ? "day-scale quiet" : "day-scale"} data-anim>
      <svg
        width={METER_W}
        height={METER_H}
        viewBox={`0 0 ${METER_W} ${METER_H}`}
        shapeRendering="crispEdges"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <clipPath id={clipId}>
            <rect ref={clipRef} width={METER_W + 1} height={METER_H} transform={`matrix(${scale} 0 0 1 0 0)`} />
          </clipPath>
        </defs>
        <g className="scale-track">
          <path d={METER_TICKS.minor} />
          <path d={METER_TICKS.major} className="scale-major" />
        </g>
        <g className="scale-ink" clipPath={`url(#${clipId})`}>
          <path d={METER_TICKS.minor} />
          <path d={METER_TICKS.major} />
        </g>
      </svg>
      {quiet ? (
        <span className="quiet-day">
          <span className="quiet-mark" aria-hidden="true" />A quiet day
        </span>
      ) : null}
    </div>
  );
}

type Counts = { significance: number | null; entry: number | null };

function DayHead({ day, entry, from }: { day: Day; entry: number | null; from: Counts }) {
  const p = dateParts(day.date);
  const sig = useCount(day.significance, from.significance);
  const ent = useCount(entry ?? 0, from.entry);
  return (
    <header className="day-head">
      <p className="day-meta" data-anim>
        <span>{p.weekday}</span>
        {entry ? (
          <>
            <span className="sep" aria-hidden="true" />
            <span className="entry">
              Entry{" "}
              <span className="entry-value">
                <NumberFlow value={ent.shown} animated={ent.animated} respectMotionPreference {...FLOW_TIMING} />
              </span>
            </span>
          </>
        ) : null}
        <span className="sep" aria-hidden="true" />
        <span className="sig">
          Significance{" "}
          <span className="sig-value" data-sig={day.significance}>
            <NumberFlow value={sig.shown} animated={sig.animated} respectMotionPreference {...FLOW_TIMING} />
          </span>
        </span>
      </p>
      <Meter value={sig.shown} animated={sig.animated} quiet={day.quiet_day} />
      {day.tags.length ? (
        <p className="day-tags" data-anim>
          <span className="sr-only">Tags: </span>
          {day.tags.map((t) => (
            <span key={t} className="tag">
              {t}
            </span>
          ))}
        </p>
      ) : null}
      <h1 className="day-title" data-anim data-split>
        {day.title}
      </h1>
      {day.summary ? (
        <p className="day-dek" data-anim data-split>
          {day.summary}
        </p>
      ) : null}
      <hr className="day-rule" data-anim />
    </header>
  );
}

/** A steady placeholder while a slow day loads (only after 150 ms). */
function Skeleton() {
  return (
    <div className="day-skeleton" role="status" aria-label="Loading the day">
      <span className="sk sk-meta" />
      <span className="sk sk-scale" />
      <span className="sk sk-title" />
      <span className="sk sk-dek" />
      {[100, 96, 99, 92, 97, 64].map((w, i) => (
        <span key={i} className="sk sk-line" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

/**
 * The essay for a day. It first shows the server-rendered `day`. After a
 * client-side navigation it shows the day chosen on the dial, taken from the
 * Chronicle context. Days change with a restrained, direction-aware reveal:
 * the old day lifts away, the title and standfirst rise line by line through
 * masks (descending instead when travelling back in time), the essay follows.
 */
export function DayView({ day }: { day: Day | null }) {
  const { currentDay, loading, reducedMotion, firstDate, entryOf, registerView, seedDay } = useChronicle();
  const shown = currentDay === undefined ? day : currentDay;
  const rootRef = useRef<HTMLElement>(null);
  const dir = useRef<1 | -1>(1);
  const mounted = useRef(false);

  // Remember the previous day's numbers so the new ones can count from them.
  const key = shown?.date ?? null;
  const entry = shown ? entryOf(shown.date) : null;
  const [counts, setCounts] = useState({
    key,
    now: { significance: shown?.significance ?? null, entry } as Counts,
    prev: { significance: null, entry: null } as Counts,
  });
  let from = counts.prev;
  if (counts.key !== key) {
    from = counts.now;
    setCounts({ key, now: { significance: shown?.significance ?? null, entry }, prev: counts.now });
  }

  useEffect(() => {
    if (day) seedDay(day);
  }, [day, seedDay]);

  const { contextSafe } = useGSAP({ scope: rootRef });

  // Hand Chronicle a way to fade the current day out before swapping it.
  useEffect(() => {
    const animateOut = contextSafe(
      (direction: 1 | -1) =>
        new Promise<void>((resolve) => {
          dir.current = direction;
          const root = rootRef.current;
          if (!root) return resolve();
          const els = root.querySelectorAll("[data-anim]");
          if (reducedMotion || els.length === 0) {
            gsap.set(els, { autoAlpha: 0 });
            return resolve();
          }
          gsap.to(els, {
            autoAlpha: 0,
            y: -10 * direction,
            duration: 0.2,
            ease: "power2.in",
            stagger: 0.015,
            overwrite: true,
            onComplete: () => resolve(),
            onInterrupt: () => resolve(),
          });
        }),
    );
    registerView({ animateOut });
    return () => registerView(null);
  }, [contextSafe, reducedMotion, registerView]);

  // Bring a newly swapped-in day in. The server-rendered first day is left to the intro.
  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      if (!mounted.current) {
        mounted.current = true;
        return;
      }
      const els = gsap.utils.toArray<HTMLElement>(root.querySelectorAll("[data-anim]"));
      if (reducedMotion) {
        gsap.fromTo(els, { autoAlpha: 0, y: 0 }, { autoAlpha: 1, duration: 0.2, ease: "none", overwrite: true });
        return;
      }
      const d = dir.current;
      const lead = els.filter((el) => !el.hasAttribute("data-split") && !el.classList.contains("essay"));
      const splitEls = els.filter((el) => el.hasAttribute("data-split"));
      const body = els.filter((el) => el.classList.contains("essay"));
      const splits = splitEls.map(splitLines);
      gsap.set(splitEls, { autoAlpha: 1, y: 0 });
      const tl = gsap.timeline({ defaults: { ease: EASE }, onComplete: () => splits.forEach((s) => s.revert()) });
      tl.fromTo(lead, { autoAlpha: 0, y: 8 * d }, { autoAlpha: 1, y: 0, duration: DURATION, stagger: 0.04 }, 0);
      splits.forEach((s, k) =>
        tl.fromTo(s.lines, { yPercent: 120 * d }, { yPercent: 0, duration: 0.72, stagger: 0.06 }, 0.06 + k * 0.1),
      );
      tl.fromTo(body, { autoAlpha: 0, y: 14 * d }, { autoAlpha: 1, y: 0, duration: 0.7 }, 0.2);
    },
    { dependencies: [key ?? "missing"], scope: rootRef },
  );

  return (
    <article className="day" ref={rootRef} aria-busy={loading || undefined}>
      {loading ? <Skeleton /> : null}
      {shown ? (
        <div key={shown.date} className="day-inner">
          <DayHead day={shown} entry={entry} from={from} />
          <Essay text={shown.essay} endMark />
        </div>
      ) : (
        <div key="missing" className="day-inner missing">
          <header className="day-head">
            <p className="day-meta" data-anim>
              Not yet written
            </p>
            <h1 className="day-title" data-anim data-split>
              This day has not been written
            </h1>
          </header>
          <div className="missing-body essay" data-anim>
            <p>
              The chronicle is written one night at a time, from the public record of each day
              {firstDate ? `, beginning on the ${formatLong(firstDate)}` : ""}. Turn the dial to find a day that has
              already been set down.
            </p>
          </div>
        </div>
      )}
    </article>
  );
}
