/**
 * Geometry for the fan-shaped day dial (docs/PLAN.md §12.1).
 *
 * Ticks hang from a shallow arch that dips toward the edges. Each tick leans
 * outward as it moves away from the centre, so the lines read as rays meeting
 * at a point below the screen. Spacing tightens near the edges, like a scale
 * seen in perspective. Everything is exact and deterministic: no randomness.
 *
 * All values are CSS pixels. `o` is a tick's offset from the dial position in
 * tick units (o = index − position), so the centre tick has o = 0. A future
 * months/years zoom only changes what one tick stands for; the geometry stays
 * the same.
 */

export type DialLayout = {
  width: number;
  height: number;
  /** ticks visible on each side of the centre */
  half: number;
  cx: number;
  /** y of the centre tick's top end */
  topY: number;
  /** how far tick tops drop between the centre and the edge */
  dip: number;
  /** length of an ordinary day tick at the centre */
  baseLen: number;
  /** lean of the outermost tick, in radians */
  maxLean: number;
  /** horizontal half-extent the ticks spread across */
  spread: number;
  /** perspective compression toward the edges: x ∝ sin(curve·u) */
  curve: number;
};

/** 0 = an ordinary day, 1 = the first day of a month, 2 = the first day of a year. */
export type TickKind = 0 | 1 | 2;

/** Length multiplier per tick kind: month starts are longer, years longer still. */
export const KIND_LENGTH: Record<TickKind, number> = { 0: 1, 1: 1.3, 2: 1.5 };

/** Base ink strength per tick kind, before the edge fade and centre emphasis. */
export const KIND_INK: Record<TickKind, number> = { 0: 0.34, 1: 0.62, 2: 0.82 };

export type TickGeom = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** normalised offset, −1…1 */
  u: number;
  /** 1 at the centre tick, falling linearly to 0 one tick away */
  emphasis: number;
  /** 1 near the centre, fading toward the edges */
  fade: number;
  lean: number;
};

export function dialHeight(viewportWidth: number): number {
  return viewportWidth < 640 ? 150 : 204;
}

export function dialLayout(width: number, height: number): DialLayout {
  const mobile = width < 640;
  const half = mobile ? 12 : width < 1024 ? 16 : 20;
  return {
    width,
    height,
    half,
    cx: width / 2,
    topY: mobile ? 36 : 46,
    dip: height * (mobile ? 0.3 : 0.32),
    baseLen: height * (mobile ? 0.33 : 0.36),
    maxLean: (60 * Math.PI) / 180,
    spread: width / 2 - (mobile ? 10 : 28),
    curve: 0.9,
  };
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Horizontal position of a tick's top end. */
export function xOf(u: number, L: DialLayout): number {
  return L.cx + (L.spread * Math.sin(L.curve * u)) / Math.sin(L.curve);
}

/** How many pixels a tick moves at the centre when the position changes by one. Used for drag mapping. */
export function pxPerTick(L: DialLayout): number {
  return (L.spread * L.curve) / Math.sin(L.curve) / L.half;
}

export function tickGeometry(o: number, L: DialLayout, kind: TickKind = 0): TickGeom | null {
  const u = o / L.half;
  const au = Math.abs(u);
  if (au > 1.04) return null;
  const emphasis = Math.max(0, 1 - Math.abs(o));
  const lean = Math.sign(u) * L.maxLean * Math.pow(au, 1.3);
  const len = L.baseLen * (1 - 0.22 * au) * KIND_LENGTH[kind] * (1 + 0.22 * emphasis);
  const x1 = xOf(u, L);
  const y1 = L.topY + L.dip * au * au;
  return {
    x1,
    y1,
    x2: x1 - len * Math.sin(lean),
    y2: y1 + len * Math.cos(lean),
    u,
    emphasis,
    fade: 1 - 0.94 * smoothstep(0.3, 1.02, au),
    lean,
  };
}

/** Final stroke opacity for a tick: its kind's ink, pulled to full ink at the centre, faded at the edges. */
export function tickInk(g: TickGeom, kind: TickKind): number {
  const base = KIND_INK[kind];
  return (base + (1 - base) * g.emphasis) * g.fade;
}

/**
 * Snap a coordinate so a stroke of `strokeCss` CSS px lands on whole device
 * pixels: centred on a pixel for odd device widths, on a pixel edge for even.
 */
export function snap(v: number, dpr: number, strokeCss = 0): number {
  const wd = Math.round(strokeCss * dpr);
  const off = wd % 2 === 1 ? 0.5 : 0;
  return (Math.round(v * dpr - off) + off) / dpr;
}

/** A stroke width that covers a whole number of device pixels (at least one). */
export function hairline(dpr: number, css = 1): number {
  return Math.max(1, Math.round(css * dpr)) / dpr;
}

/** The visible index window for a position: [first, last], padded by two ticks. */
export function visibleRange(position: number, L: DialLayout): [number, number] {
  return [Math.floor(position) - L.half - 2, Math.ceil(position) + L.half + 2];
}

/** Nearest tick index to a pointer x, given the current position. */
export function indexAtX(x: number, position: number, L: DialLayout): number {
  const [first, last] = visibleRange(position, L);
  let best = Math.round(position);
  let bestDist = Infinity;
  for (let i = first; i <= last; i++) {
    const g = tickGeometry(i - position, L);
    if (!g) continue;
    const mid = (g.x1 + g.x2) / 2;
    const d = Math.abs(mid - x);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
