"use client";

import NumberFlow from "@number-flow/react";
import { useEffect, useRef, useState } from "react";

import { dateParts, formatLong } from "@/lib/dates";
import { gsap, useGSAP } from "@/lib/gsap";
import { DURATION, EASE, FLOW_TIMING } from "@/lib/motion";
import type { Day } from "@/lib/types";

import { useChronicle } from "./Chronicle";
import { Essay } from "./Essay";

/** The significance score. A new day's score counts from the previous day's value to its own. */
function Score({ value, from }: { value: number; from: number | null }) {
  const [shown, setShown] = useState(from ?? value);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(value));
    return () => cancelAnimationFrame(id);
  }, [value]);
  return <NumberFlow value={shown} respectMotionPreference {...FLOW_TIMING} />;
}

function MetaLine({ day, fromScore }: { day: Day; fromScore: number | null }) {
  const p = dateParts(day.date);
  return (
    <p className="day-meta" data-anim>
      <span className="meta-group">
        <span>{p.weekday}</span>
        <span className="sep" aria-hidden="true" />
        <span className="sig">
          Significance{" "}
          <span className="sig-value" data-sig={day.significance}>
            <Score value={day.significance} from={fromScore} />
          </span>
        </span>
        {day.quiet_day ? (
          <>
            <span className="sep" aria-hidden="true" />
            <span>A quiet day</span>
          </>
        ) : null}
      </span>
      {day.tags.length ? <span className="sep meta-sep" aria-hidden="true" /> : null}
      <span className="meta-group meta-tags">
        {day.tags.map((t, i) => (
          <span key={t} className="tag">
            {i > 0 ? <span className="sep tag-sep" aria-hidden="true" /> : null}
            {t}
          </span>
        ))}
      </span>
    </p>
  );
}

/** A steady placeholder while a slow day loads (only after 150 ms). */
function Skeleton() {
  return (
    <div className="day-skeleton" role="status" aria-label="Loading the day">
      <span className="sk sk-meta" />
      <span className="sk sk-title" />
      {[100, 96, 99, 92, 97, 64].map((w, i) => (
        <span key={i} className="sk sk-line" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

/**
 * The essay for a day. It first shows the server-rendered `day`. After a
 * client-side navigation it shows the day chosen on the dial, taken from the
 * Chronicle context. Days change with a short crossfade and a small vertical
 * offset that follows the direction of travel in time.
 */
export function DayView({ day }: { day: Day | null }) {
  const { currentDay, loading, reducedMotion, firstDate, registerView, seedDay } = useChronicle();
  const shown = currentDay === undefined ? day : currentDay;
  const rootRef = useRef<HTMLElement>(null);
  const dir = useRef<1 | -1>(1);
  const mounted = useRef(false);

  // Remember the previous day's score so the new one can count from it.
  const key = shown?.date ?? null;
  const [score, setScore] = useState({ key, value: shown?.significance ?? null, prev: null as number | null });
  let fromScore = score.prev;
  if (score.key !== key) {
    fromScore = score.value;
    setScore({ key, value: shown?.significance ?? null, prev: score.value });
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
            overwrite: true,
            onComplete: () => resolve(),
            onInterrupt: () => resolve(),
          });
        }),
    );
    registerView({ animateOut });
    return () => registerView(null);
  }, [contextSafe, reducedMotion, registerView]);

  // Bring a newly swapped-in day in. The server-rendered first day is shown as is.
  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;
      if (!mounted.current) {
        mounted.current = true;
        return;
      }
      const els = root.querySelectorAll("[data-anim]");
      if (reducedMotion) {
        gsap.fromTo(els, { autoAlpha: 0, y: 0 }, { autoAlpha: 1, duration: 0.2, ease: "none", overwrite: true });
        return;
      }
      gsap.fromTo(
        els,
        { autoAlpha: 0, y: 16 * dir.current },
        { autoAlpha: 1, y: 0, duration: DURATION, ease: EASE, stagger: 0.05, overwrite: true },
      );
    },
    { dependencies: [key ?? "missing"], scope: rootRef },
  );

  return (
    <article className="day" ref={rootRef} aria-busy={loading || undefined}>
      {loading ? <Skeleton /> : null}
      {shown ? (
        <div key={shown.date} className="day-inner">
          <MetaLine day={shown} fromScore={fromScore} />
          <h1 className="day-title" data-anim>
            {shown.title}
          </h1>
          <Essay text={shown.essay} />
        </div>
      ) : (
        <div key="missing" className="day-inner missing">
          <p className="day-meta" data-anim>
            Not yet written
          </p>
          <h1 className="day-title" data-anim>
            This day has not been written
          </h1>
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
