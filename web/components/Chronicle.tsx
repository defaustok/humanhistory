"use client";

import { usePathname } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { track } from "@/lib/analytics";
import { dateFromPath, formatLong, nearestIndex } from "@/lib/dates";
import type { Day, IndexEntry } from "@/lib/types";
import { useReducedMotion } from "@/lib/useReducedMotion";

import { DateHeading } from "./DateHeading";
import { Dial, type DialHandle } from "./Dial";

export type ViewHandle = { animateOut: (direction: 1 | -1) => Promise<void> };

type ChronicleContextValue = {
  /**
   * The day to show after a client-side navigation.
   * `undefined` → no client navigation yet, so show the server-rendered day.
   * `null` → navigated to a day that doesn't exist.
   */
  currentDay: Day | null | undefined;
  loading: boolean;
  reducedMotion: boolean;
  firstDate: string | null;
  registerView: (handle: ViewHandle | null) => void;
  seedDay: (day: Day) => void;
};

const ChronicleContext = createContext<ChronicleContextValue | null>(null);

export function useChronicle(): ChronicleContextValue {
  const ctx = use(ChronicleContext);
  if (!ctx) throw new Error("useChronicle must be used inside <Chronicle>");
  return ctx;
}

function initialState(dates: string[], pathname: string | null) {
  const fromPath = dateFromPath(pathname);
  const last = dates.length - 1;
  if (fromPath === null) return { index: last, missing: null as string | null };
  if (fromPath === "invalid") return { index: last, missing: "invalid" };
  const exact = dates.indexOf(fromPath);
  if (exact >= 0) return { index: exact, missing: null };
  return { index: nearestIndex(dates, fromPath), missing: fromPath };
}

/**
 * Lives in the root layout, so it never remounts. Holds the dial position and
 * the selected day, and swaps days on the client: fetch from /api/day, run the
 * GSAP transition, then history.pushState. A URL loaded directly is still
 * server-rendered by its page.
 */
export function Chronicle({ index: initialIndex, children }: { index: IndexEntry[]; children: ReactNode }) {
  const pathname = usePathname();
  const reducedMotion = useReducedMotion();
  const [index, setIndex] = useState(initialIndex);
  const dates = useMemo(() => index.map((d) => d.date), [index]);
  const titles = useMemo(() => index.map((d) => d.title), [index]);

  const [init] = useState(() => initialState(dates, pathname));
  const [selected, setSelected] = useState(init.index);
  const [preview, setPreview] = useState(init.index);
  const [missing, setMissing] = useState<string | null>(init.missing);
  const [currentDay, setCurrentDay] = useState<Day | null | undefined>(undefined);
  const [loading, setLoading] = useState(false);

  const viewRef = useRef<ViewHandle | null>(null);
  const dialRef = useRef<DialHandle>(null);
  const cache = useRef(new Map<string, Promise<Day | null>>());
  const token = useRef(0);
  const active = useRef<string | null>(init.missing ?? dates[init.index] ?? null);

  // At build time the private API can't be reached, so a prerendered page may
  // arrive with an empty index. In that case fetch it from the browser.
  useEffect(() => {
    if (initialIndex.length > 0) return;
    let cancelled = false;
    fetch("/api/index")
      .then((r) => (r.ok ? r.json() : { days: [] }))
      .then((data: { days: IndexEntry[] }) => {
        if (cancelled || !data.days?.length) return;
        const ds = data.days.map((d) => d.date);
        const s = initialState(ds, window.location.pathname);
        setIndex(data.days);
        setSelected(s.index);
        setPreview(s.index);
        active.current = s.missing ?? ds[s.index] ?? null;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initialIndex.length]);

  const fetchDay = useCallback((date: string): Promise<Day | null> => {
    let p = cache.current.get(date);
    if (!p) {
      p = fetch(`/api/day/${date}`).then((r) => {
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`day ${date}: ${r.status}`);
        return r.json() as Promise<Day>;
      });
      p.catch(() => cache.current.delete(date));
      cache.current.set(date, p);
    }
    return p;
  }, []);

  const transition = useCallback(
    async (date: string, push: boolean) => {
      if (active.current === date) return;
      const direction = active.current && date < active.current ? -1 : 1;
      active.current = date;
      const t = ++token.current;
      if (push) window.history.pushState(null, "", `/${date}`);
      const out = viewRef.current?.animateOut(direction) ?? Promise.resolve();
      const slow = window.setTimeout(() => t === token.current && setLoading(true), 150);
      let day: Day | null = null;
      try {
        [day] = await Promise.all([fetchDay(date), out]);
      } catch {
        await out;
        day = null;
      }
      window.clearTimeout(slow);
      if (t !== token.current) return;
      // A new day starts at its beginning. The old text is already faded out, so nothing visibly jumps.
      if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" });
      setLoading(false);
      setMissing(day ? null : date);
      setCurrentDay(day);
      document.title = day ? `${day.title} · ${formatLong(date)} — HumanHistory` : "An unwritten day — HumanHistory";
      // Warm the neighbours so the next turn of the dial feels instant.
      const i = dates.indexOf(date);
      for (const n of [dates[i - 1], dates[i + 1]]) if (n) fetchDay(n).catch(() => {});
    },
    [dates, fetchDay],
  );

  const onPreview = useCallback((i: number) => setPreview(i), []);

  const onSettle = useCallback(
    (i: number, source: "user" | "program") => {
      const date = dates[i];
      if (!date) return;
      setSelected(i);
      setPreview(i);
      if (source === "user" && active.current !== date) track("dial_scrub", { date });
      void transition(date, true);
    },
    [dates, transition],
  );

  // Back/Forward: our pushState entries keep Next's router tree, so only our
  // own state has to follow the URL.
  useEffect(() => {
    const onPop = () => {
      const fromPath = dateFromPath(window.location.pathname);
      const date = fromPath === null ? dates[dates.length - 1] : fromPath;
      if (!date) return;
      const i = date === "invalid" ? -1 : dates.indexOf(date);
      if (i >= 0) {
        setSelected(i);
        setPreview(i);
        dialRef.current?.goTo(i);
        void transition(date, false);
      } else {
        const direction = active.current && date < active.current ? -1 : 1;
        active.current = date;
        token.current++;
        void (viewRef.current?.animateOut(direction) ?? Promise.resolve()).then(() => {
          setMissing(date);
          setCurrentDay(null);
        });
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [dates, transition]);

  const registerView = useCallback((h: ViewHandle | null) => {
    viewRef.current = h;
  }, []);
  const seedDay = useCallback((day: Day) => {
    if (!cache.current.has(day.date)) cache.current.set(day.date, Promise.resolve(day));
  }, []);

  const ctx = useMemo<ChronicleContextValue>(
    () => ({ currentDay, loading, reducedMotion, firstDate: dates[0] ?? null, registerView, seedDay }),
    [currentDay, loading, reducedMotion, dates, registerView, seedDay],
  );

  const headingDate = missing && preview === selected ? (missing === "invalid" ? null : missing) : (dates[preview] ?? null);

  return (
    <ChronicleContext value={ctx}>
      <div className="shell">
        <header className="masthead">
          <DateHeading date={headingDate} reducedMotion={reducedMotion} />
        </header>
        <main id="main" className={preview !== selected ? "column scrubbing" : "column"}>
          {children}
        </main>
      </div>
      <Dial
        ref={dialRef}
        dates={dates}
        titles={titles}
        selected={selected}
        reducedMotion={reducedMotion}
        onPreview={onPreview}
        onSettle={onSettle}
      />
    </ChronicleContext>
  );
}
