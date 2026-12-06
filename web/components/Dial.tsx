"use client";

import { useEffect, useId, useImperativeHandle, useRef, type Ref } from "react";

import { addDays, addMonths, dateParts, formatLong, monthShort, nearestIndex, todayUTC } from "@/lib/dates";
import { clamp, indexAtPoint, pxPerTick } from "@/lib/dial/geometry";
import { DialRenderer, INTRO_LENGTH } from "@/lib/dial/renderer";
import { Draggable, gsap, useGSAP } from "@/lib/gsap";
import { introPending } from "@/lib/intro";
import { EASE } from "@/lib/motion";

export type DialHandle = {
  goTo: (i: number) => void;
  /** Add the dial's part of the first-load intro to a timeline. */
  intro: (tl: gsap.core.Timeline, at: number) => void;
  /** Draw the dial in full at once (the intro was skipped). */
  endIntro: () => void;
};

type Props = {
  ref?: Ref<DialHandle>;
  dates: string[];
  titles: string[];
  selected: number;
  /** A day's essay is on the page (not the unwritten-day page), so reading progress applies. */
  reading?: boolean;
  reducedMotion: boolean;
  onPreview: (i: number) => void;
  onSettle: (i: number, source: "user" | "program") => void;
};

type Source = "user" | "program";

type Api = {
  goTo: (i: number, source?: Source, duration?: number) => void;
  setDates: (d: string[]) => void;
  pos: () => number;
  measure: () => void;
  intro: (tl: gsap.core.Timeline, at: number) => void;
  endIntro: () => void;
};

/** "Sat 14 Nov 2026" for the readout. */
function readoutDate(date: string): string {
  const p = dateParts(date);
  return `${p.weekday.slice(0, 3)} ${p.day} ${monthShort(date)} ${p.year}`;
}

/**
 * The always-visible day dial (PLAN §12): an engraved bezel at the foot of the
 * page. One tick is one day; the tick under the nib is the selected day. Drag
 * with inertia that snaps to a whole day, wheel/trackpad, touch, click a tick,
 * or use the keyboard (role="slider"). Hovering or scrubbing shows a readout of
 * the date and title under the nib, and the nib gives a small detent as each
 * day passes under it. It redraws only while something changes.
 */
export function Dial({ ref, dates, titles, selected, reading = true, reducedMotion, onPreview, onSettle }: Props) {
  const gradientId = `dial-rim-${useId().replace(/:/g, "")}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const ticksRef = useRef<SVGGElement>(null);
  const labelsRef = useRef<SVGGElement>(null);
  const rimRef = useRef<SVGPathElement>(null);
  const fillRef = useRef<SVGPathElement>(null);
  const nibRef = useRef<SVGGElement>(null);
  const stemRef = useRef<SVGPathElement>(null);
  const markerRef = useRef<SVGPathElement>(null);
  const focusRef = useRef<SVGRectElement>(null);
  const proxyRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const roDateRef = useRef<HTMLSpanElement>(null);
  const roTitleRef = useRef<HTMLSpanElement>(null);

  const latest = useRef({ dates, titles, onPreview, onSettle, reducedMotion, reading });
  useEffect(() => {
    latest.current = { dates, titles, onPreview, onSettle, reducedMotion, reading };
  });

  const api = useRef<Api | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      goTo: (i: number) => api.current?.goTo(i, "program"),
      intro: (tl, at) => api.current?.intro(tl, at),
      endIntro: () => api.current?.endIntro(),
    }),
    [],
  );

  useGSAP(
    (_ctx, contextSafe) => {
      const root = rootRef.current!;
      const svg = svgRef.current!;
      const proxy = proxyRef.current!;
      const nib = nibRef.current!;
      const readout = readoutRef.current!;
      const reduced = latest.current.reducedMotion;
      const renderer = new DialRenderer(svg, {
        ticks: ticksRef.current!,
        labels: labelsRef.current!,
        rim: rimRef.current,
        fill: fillRef.current,
        nib,
        stem: stemRef.current,
        marker: markerRef.current,
        focus: focusRef.current,
      });
      renderer.setDates(latest.current.dates);
      // The intro grows the ticks from nothing: start empty rather than flash the full dial first.
      if (introPending()) renderer.setIntro(0);

      const s = {
        pos: selected,
        n: latest.current.dates.length,
        ppt: 32,
        lastPreview: selected,
        lastDetent: Math.round(selected),
        tween: null as gsap.core.Tween | null,
        wheelTimer: 0,
        interacted: false,
        scrubbing: false,
        hover: null as number | null,
        raf: 0,
        readoutShown: false,
        readoutIdx: Number.NaN,
        readoutHide: null as gsap.core.Tween | null,
      };
      renderer.setPosition(s.pos);

      const setAria = (i: number) => {
        const d = latest.current.dates[i];
        root.setAttribute("aria-valuenow", String(i));
        if (d) root.setAttribute("aria-valuetext", `${formatLong(d)} — ${latest.current.titles[i] ?? ""}`);
      };

      /* ── readout: the date and title of the day under the nib (scrub) or under the pointer (hover) ── */

      const fillReadout = (i: number) => {
        const ds = latest.current.dates;
        const n = ds.length;
        if (!n) return;
        let date: string;
        let title: string;
        if (i >= 0 && i < n) {
          date = ds[i];
          title = latest.current.titles[i] ?? "";
        } else if (i >= n) {
          date = addDays(ds[n - 1], i - n + 1);
          const today = todayUTC();
          title = date === today ? "Today, written when the day ends" : date < today ? "Not yet written" : "Still to come";
        } else {
          date = addDays(ds[0], i);
          title = "Before the chronicle began";
        }
        roDateRef.current!.textContent = readoutDate(date);
        roTitleRef.current!.textContent = title;
        readout.dataset.kind = i >= 0 && i < n ? "day" : "empty";
      };

      const readoutX = (i: number) => {
        const L = renderer.layout;
        const half = readout.offsetWidth / 2;
        const dx = renderer.tickX(i) - L.cx;
        const room = Math.max(0, L.width / 2 - half - 12);
        return clamp(dx, -room, room);
      };

      const showReadout = (i: number, mode: "hover" | "scrub") => {
        if (i !== s.readoutIdx) {
          fillReadout(i);
          s.readoutIdx = i;
        }
        s.readoutHide?.kill();
        s.readoutHide = null;
        const x = mode === "hover" ? readoutX(i) : 0;
        if (!s.readoutShown) {
          s.readoutShown = true;
          gsap.set(readout, { xPercent: -50, x });
          gsap.to(readout, { autoAlpha: 1, duration: 0.16, ease: "power2.out", overwrite: "auto" });
        } else if (reduced) {
          gsap.set(readout, { x });
        } else {
          gsap.to(readout, { x, duration: 0.35, ease: EASE, overwrite: "auto" });
        }
      };

      const hideReadout = (delay = 0) => {
        if (!s.readoutShown || s.readoutHide) return;
        s.readoutHide = gsap.to(readout, {
          autoAlpha: 0,
          duration: 0.22,
          delay,
          ease: "power2.out",
          onComplete: () => {
            s.readoutShown = false;
            s.readoutHide = null;
          },
        });
      };

      /* ── detent: the nib swings a hair toward the travel as each day passes under it ── */

      const detent = (dir: 1 | -1) => {
        if (reduced) return;
        gsap.fromTo(
          nib,
          { rotation: 6 * dir },
          { rotation: 0, duration: 0.34, ease: "power3.out", svgOrigin: renderer.nibOrigin(), overwrite: true },
        );
      };

      const setPos = (p: number) => {
        s.pos = p;
        renderer.setPosition(p);
        renderer.render();
        if (s.n === 0) return;
        const step = Math.round(p);
        if (step !== s.lastDetent) {
          detent(step > s.lastDetent ? 1 : -1);
          s.lastDetent = step;
        }
        const r = clamp(step, 0, s.n - 1);
        if (s.scrubbing) showReadout(r, "scrub");
        if (r !== s.lastPreview) {
          s.lastPreview = r;
          latest.current.onPreview(r);
          setAria(r);
        }
      };

      const syncProxy = () => {
        gsap.set(proxy, { x: -s.pos * s.ppt });
        draggable.update();
      };

      // The hint retires for good once the dial has been found (hover, drag, wheel or keys).
      const retireHint = () => {
        if (s.interacted) return;
        s.interacted = true;
        if (hintRef.current) gsap.to(hintRef.current, { autoAlpha: 0, duration: 0.15, ease: "power2.out", overwrite: true });
      };

      const beginScrub = () => {
        s.scrubbing = true;
        if (s.hover !== null) {
          s.hover = null;
          renderer.setHover(null);
        }
        retireHint();
      };

      const settle = (source: Source) => {
        if (s.n === 0) return;
        const i = clamp(Math.round(s.pos), 0, s.n - 1);
        if (s.pos !== i) setPos(i); // land exactly on the tick
        if (s.scrubbing) {
          s.scrubbing = false;
          hideReadout(0.9);
        }
        latest.current.onSettle(i, source);
      };

      const goTo = contextSafe!((target: number, source: Source = "program", duration?: number) => {
        if (s.n === 0) return;
        const i = clamp(Math.round(target), 0, s.n - 1);
        s.tween?.kill();
        draggable.tween?.kill();
        const d = reduced ? 0 : (duration ?? Math.min(0.6, 0.35 + Math.abs(i - s.pos) * 0.01));
        if (d === 0) {
          setPos(i);
          syncProxy();
          settle(source);
          return;
        }
        s.tween = gsap.to(s, {
          pos: i,
          duration: d,
          ease: EASE,
          onUpdate: () => setPos(s.pos),
          onComplete: () => {
            syncProxy();
            settle(source);
          },
        });
      });

      const draggable = Draggable.create(proxy, {
        type: "x",
        trigger: root,
        inertia: !reduced,
        edgeResistance: 0.85,
        minimumMovement: 3,
        cursor: "grab",
        activeCursor: "grabbing",
        allowContextMenu: true,
        zIndexBoost: false,
        // Inertia always comes to rest exactly on a whole day.
        snap: (v: number) => Math.round(v / s.ppt) * s.ppt,
        onPress() {
          s.tween?.kill();
          gsap.set(proxy, { x: -s.pos * s.ppt });
          this.update();
        },
        onDragStart() {
          beginScrub();
        },
        onDrag() {
          setPos(-this.x / s.ppt);
        },
        onThrowUpdate() {
          setPos(-this.x / s.ppt);
        },
        onThrowComplete() {
          setPos(-this.x / s.ppt);
          settle("user");
        },
        onDragEnd() {
          if (reduced) goTo(s.pos, "user", 0);
        },
        onClick(e: PointerEvent | MouseEvent | TouchEvent) {
          const pt = "changedTouches" in e ? e.changedTouches[0] : (e as MouseEvent);
          const r = root.getBoundingClientRect();
          const L = renderer.layout;
          const i = indexAtPoint(pt.clientX - r.left, pt.clientY - r.top, s.pos, L);
          const base = Math.round(s.pos);
          goTo(clamp(i, base - L.half, base + L.half), "user");
        },
      })[0];

      const applyBounds = () => {
        draggable.applyBounds({ minX: -Math.max(0, s.n - 1) * s.ppt, maxX: 0 });
      };

      /* ── reading progress: the selected tick thickens from the rim down as the reader goes ── */

      const measureProgress = () => {
        s.raf = 0;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        renderer.setProgress(!latest.current.reading ? 0 : max > 4 ? window.scrollY / max : 1);
        renderer.render();
      };
      const onScroll = () => {
        if (!s.raf) s.raf = requestAnimationFrame(measureProgress);
      };

      const resize = () => {
        const w = root.clientWidth;
        const h = root.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, window.devicePixelRatio || 1);
        s.ppt = pxPerTick(renderer.layout);
        applyBounds();
        syncProxy();
        renderer.render(true);
      };

      const onWheel = (e: WheelEvent) => {
        if (s.n === 0) return;
        e.preventDefault();
        beginScrub();
        s.tween?.kill();
        draggable.tween?.kill();
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        const unit = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 400 : 1;
        setPos(clamp(s.pos + (delta * unit * 0.5) / s.ppt, -0.4, s.n - 1 + 0.4));
        syncProxy();
        window.clearTimeout(s.wheelTimer);
        s.wheelTimer = window.setTimeout(() => goTo(s.pos, "user", 0.35), 120);
      };

      const onKey = (e: KeyboardEvent) => {
        // Mid-tween, step from where the dial is heading, so fast key repeats never lose a day.
        const from = s.tween?.isActive() ? (s.tween.vars.pos as number) : s.pos;
        const cur = clamp(Math.round(from), 0, Math.max(0, s.n - 1));
        let next: number | null = null;
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = cur - 1;
        else if (e.key === "ArrowRight" || e.key === "ArrowUp") next = cur + 1;
        else if (e.key === "PageDown" || e.key === "PageUp") {
          // One calendar month, landing on the nearest published day.
          const step = e.key === "PageUp" ? 1 : -1;
          const ds = latest.current.dates;
          next = ds[cur] ? nearestIndex(ds, addMonths(ds[cur], step)) : cur;
          if (next === cur) next = cur + step;
        } else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = s.n - 1;
        if (next === null) return;
        e.preventDefault();
        beginScrub();
        goTo(next, "user", 0.35);
      };

      const clearHover = () => {
        if (s.hover === null) return;
        s.hover = null;
        renderer.setHover(null);
        renderer.render();
        if (!s.scrubbing) hideReadout();
      };

      const onPointerMove = (e: PointerEvent) => {
        if (e.pointerType !== "mouse" || e.buttons !== 0 || s.scrubbing || s.n === 0) return;
        const r = root.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        const L = renderer.layout;
        const dist = Math.hypot(x - L.cx, y - L.cy);
        const i = indexAtPoint(x, y, s.pos, L);
        if (dist > L.rimRadius + 16 || dist < L.labelRadius - 20 || Math.abs(i - s.pos) > L.half - 1) {
          clearHover();
          return;
        }
        if (i === s.hover) return;
        retireHint();
        s.hover = i;
        renderer.setHover(i);
        renderer.render();
        showReadout(i, "hover");
      };

      const ro = new ResizeObserver(resize);
      ro.observe(root);
      const content = new ResizeObserver(onScroll);
      content.observe(document.body);
      resize();
      measureProgress();
      setAria(clamp(selected, 0, Math.max(0, s.n - 1)));
      root.addEventListener("wheel", onWheel, { passive: false });
      root.addEventListener("keydown", onKey);
      root.addEventListener("pointermove", onPointerMove);
      root.addEventListener("pointerleave", clearHover);
      window.addEventListener("scroll", onScroll, { passive: true });

      api.current = {
        goTo,
        pos: () => s.pos,
        measure: onScroll,
        setDates: (d: string[]) => {
          s.n = d.length;
          renderer.setDates(d);
          applyBounds();
          renderer.render(true);
        },
        intro: (tl, at) => {
          const t = { v: 0 };
          renderer.setIntro(0);
          renderer.render();
          tl.to(
            t,
            {
              v: INTRO_LENGTH,
              duration: INTRO_LENGTH,
              ease: "none",
              onUpdate: () => {
                renderer.setIntro(t.v);
                renderer.render();
              },
              onComplete: () => {
                renderer.setIntro(null);
                renderer.render(true);
              },
            },
            at,
          );
          tl.fromTo(
            nib,
            { autoAlpha: 0, y: -10 },
            { autoAlpha: 1, y: 0, duration: 0.8, ease: EASE, clearProps: "opacity,visibility,transform" },
            at + 0.2,
          );
          if (stemRef.current) {
            tl.fromTo(
              stemRef.current,
              { autoAlpha: 0 },
              { autoAlpha: 1, duration: 0.4, ease: "power2.out", clearProps: "opacity,visibility" },
              at + 0.55,
            );
          }
          if (hintRef.current && !s.interacted) {
            tl.fromTo(hintRef.current, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5, ease: "power2.out" }, at + 0.9);
          }
        },
        endIntro: () => {
          renderer.setIntro(null);
          renderer.render(true);
        },
      };

      return () => {
        ro.disconnect();
        content.disconnect();
        root.removeEventListener("wheel", onWheel);
        root.removeEventListener("keydown", onKey);
        root.removeEventListener("pointermove", onPointerMove);
        root.removeEventListener("pointerleave", clearHover);
        window.removeEventListener("scroll", onScroll);
        if (s.raf) cancelAnimationFrame(s.raf);
        window.clearTimeout(s.wheelTimer);
        draggable.kill();
        api.current = null;
      };
    },
    { scope: rootRef, dependencies: [reducedMotion] },
  );

  // A new index (e.g. fetched on the client after a build-time prerender).
  useEffect(() => {
    api.current?.setDates(dates);
  }, [dates]);

  useEffect(() => {
    api.current?.measure();
  }, [reading]);

  // An outside change of the selected day (Back/Forward, a late-arriving index).
  useEffect(() => {
    const a = api.current;
    if (a && Math.round(a.pos()) !== selected) a.goTo(selected, "program");
  }, [selected]);

  const n = dates.length;
  const sel = Math.max(0, Math.min(selected, n - 1));
  return (
    <div
      ref={rootRef}
      className="dial"
      role="slider"
      tabIndex={0}
      aria-label="Day dial: choose a day of the chronicle"
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={Math.max(0, n - 1)}
      aria-valuenow={sel}
      aria-valuetext={dates[sel] ? `${formatLong(dates[sel])} — ${titles[sel] ?? ""}` : "No days yet"}
      data-testid="dial"
    >
      <svg ref={svgRef} className="dial-svg" aria-hidden="true" focusable="false">
        <defs>
          {/* The rim fades out toward the ends of the arc, as the ticks do. */}
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="currentColor" stopOpacity="0" />
            <stop offset="0.3" stopColor="currentColor" stopOpacity="1" />
            <stop offset="0.7" stopColor="currentColor" stopOpacity="1" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path ref={rimRef} className="dial-rim" stroke={`url(#${gradientId})`} />
        <g ref={ticksRef} className="dial-ticks" />
        <path ref={fillRef} className="dial-fill" visibility="hidden" />
        <g ref={labelsRef} className="dial-labels" />
        <path ref={stemRef} className="dial-stem" />
        <g ref={nibRef} className="dial-nib">
          <path ref={markerRef} className="dial-marker" fillRule="evenodd" />
        </g>
        <rect ref={focusRef} className="dial-focus" rx="7" />
      </svg>
      <div ref={readoutRef} className="dial-readout" aria-hidden="true">
        <span ref={roDateRef} className="ro-date" />
        <span ref={roTitleRef} className="ro-title" />
      </div>
      <div ref={hintRef} className="dial-hint" aria-hidden="true">
        Drag, scroll or use the arrow keys
      </div>
      <div ref={proxyRef} className="dial-proxy" aria-hidden="true" />
    </div>
  );
}
