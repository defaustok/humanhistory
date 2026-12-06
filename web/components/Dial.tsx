"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

import { addMonths, formatLong, nearestIndex } from "@/lib/dates";
import { clamp, indexAtX, pxPerTick } from "@/lib/dial/geometry";
import { DialRenderer } from "@/lib/dial/renderer";
import { Draggable, gsap, useGSAP } from "@/lib/gsap";
import { EASE } from "@/lib/motion";

export type DialHandle = { goTo: (i: number) => void };

type Props = {
  ref?: Ref<DialHandle>;
  dates: string[];
  titles: string[];
  selected: number;
  reducedMotion: boolean;
  onPreview: (i: number) => void;
  onSettle: (i: number, source: "user" | "program") => void;
};

type Source = "user" | "program";

/**
 * The always-visible fan dial (PLAN §12). One tick is one day; the tick under
 * the marker is the selected day. Drag with inertia that snaps to a whole day,
 * wheel/trackpad, touch, click a tick, or use the keyboard (role="slider").
 * It redraws only while it moves.
 */
export function Dial({ ref, dates, titles, selected, reducedMotion, onPreview, onSettle }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const ticksRef = useRef<SVGGElement>(null);
  const labelsRef = useRef<SVGGElement>(null);
  const markerRef = useRef<SVGPathElement>(null);
  const proxyRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);

  const latest = useRef({ dates, titles, onPreview, onSettle, reducedMotion });
  useEffect(() => {
    latest.current = { dates, titles, onPreview, onSettle, reducedMotion };
  });

  const api = useRef<{ goTo: (i: number, source?: Source, duration?: number) => void; setDates: (d: string[]) => void; pos: () => number } | null>(null);

  useImperativeHandle(ref, () => ({ goTo: (i: number) => api.current?.goTo(i, "program") }), []);

  useGSAP(
    (_ctx, contextSafe) => {
      const root = rootRef.current!;
      const svg = svgRef.current!;
      const proxy = proxyRef.current!;
      const reduced = latest.current.reducedMotion;
      const renderer = new DialRenderer(svg, ticksRef.current!, labelsRef.current!, markerRef.current);
      renderer.setDates(latest.current.dates);

      const s = {
        pos: selected,
        n: latest.current.dates.length,
        ppt: 40,
        lastPreview: selected,
        tween: null as gsap.core.Tween | null,
        wheelTimer: 0,
        interacted: false,
      };
      renderer.setPosition(s.pos);

      const setAria = (i: number) => {
        const d = latest.current.dates[i];
        root.setAttribute("aria-valuenow", String(i));
        if (d) root.setAttribute("aria-valuetext", `${formatLong(d)} — ${latest.current.titles[i] ?? ""}`);
      };

      const setPos = (p: number) => {
        s.pos = p;
        renderer.setPosition(p);
        renderer.render();
        if (s.n === 0) return;
        const r = clamp(Math.round(p), 0, s.n - 1);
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

      const firstInteraction = () => {
        if (s.interacted) return;
        s.interacted = true;
        if (hintRef.current) gsap.to(hintRef.current, { autoAlpha: 0, duration: 0.3, ease: "power2.out" });
      };

      const settle = (source: Source) => {
        if (s.n === 0) return;
        const i = clamp(Math.round(s.pos), 0, s.n - 1);
        if (s.pos !== i) setPos(i); // land exactly on the tick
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
          firstInteraction();
          gsap.set(proxy, { x: -s.pos * s.ppt });
          this.update();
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
          const x = pt.clientX - root.getBoundingClientRect().left;
          goTo(indexAtX(x, s.pos, renderer.layout), "user");
        },
      })[0];

      const applyBounds = () => {
        draggable.applyBounds({ minX: -Math.max(0, s.n - 1) * s.ppt, maxX: 0 });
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
        firstInteraction();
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
        firstInteraction();
        goTo(next, "user", 0.35);
      };

      const ro = new ResizeObserver(resize);
      ro.observe(root);
      resize();
      setAria(clamp(selected, 0, Math.max(0, s.n - 1)));
      root.addEventListener("wheel", onWheel, { passive: false });
      root.addEventListener("keydown", onKey);

      api.current = {
        goTo,
        pos: () => s.pos,
        setDates: (d: string[]) => {
          s.n = d.length;
          renderer.setDates(d);
          applyBounds();
          renderer.render(true);
        },
      };

      return () => {
        ro.disconnect();
        root.removeEventListener("wheel", onWheel);
        root.removeEventListener("keydown", onKey);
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
        <g ref={ticksRef} className="dial-ticks" />
        <g ref={labelsRef} className="dial-labels" />
        <path ref={markerRef} className="dial-marker" />
      </svg>
      <div ref={hintRef} className="dial-hint" aria-hidden="true">
        Drag, scroll or use the arrow keys
      </div>
      <div ref={proxyRef} className="dial-proxy" aria-hidden="true" />
    </div>
  );
}
