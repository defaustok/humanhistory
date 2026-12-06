/**
 * Geometry for the day dial (docs/PLAN.md §12.1): an engraved bezel.
 *
 * The dial is the top of a large wheel whose centre sits below the screen.
 * Every day is one tick on that wheel: a true radius of one circle, hanging
 * from the rim toward the centre, with a constant angle between neighbours.
 * Lengths are structural only (day, week, month, year), never decorative,
 * and everything is exact and deterministic.
 *
 * All values are CSS pixels and radians. `o` is a tick's offset from the dial
 * position in tick units (o = index − position), so the centre tick has o = 0.
 */

export type DialLayout = {
  width: number;
  height: number;
  /** horizontal centre of the wheel */
  cx: number;
  /** vertical centre of the wheel, below the dial */
  cy: number;
  /** rim radius: every tick starts on this circle */
  radius: number;
  /** y of the rim at the centre (= cy − radius) */
  topY: number;
  /** angle between two neighbouring days */
  step: number;
  /** angle at which the wheel leaves the dial, by the screen edge or the bottom */
  span: number;
  /** ticks drawn on each side of the centre */
  half: number;
  /** length of an ordinary day tick */
  dayLen: number;
  /** radius of the band the month and year labels sit on */
  labelRadius: number;
  /** radius of the hairline rim drawn above the ticks */
  rimRadius: number;
};

/** 0 = a day, 1 = a Monday, 2 = the first day of a month, 3 = the first day of a year. */
export type TickKind = 0 | 1 | 2 | 3;

/** Length multiplier per tick kind. */
export const KIND_LENGTH: Record<TickKind, number> = { 0: 1, 1: 1.25, 2: 1.55, 3: 1.85 };

/** Base ink strength per tick kind, before the edge fade and centre emphasis. */
export const KIND_INK: Record<TickKind, number> = { 0: 0.3, 1: 0.44, 2: 0.72, 3: 0.88 };

export type TickGeom = {
  /** rim end */
  x1: number;
  y1: number;
  /** inner end */
  x2: number;
  y2: number;
  /** angle from the vertical, negative to the left */
  angle: number;
  /** normalised angle, −1…1 across the visible arc */
  u: number;
  /** 1 at the centre tick, falling linearly to 0 one tick away */
  emphasis: number;
  /** 1 near the centre, fading toward the edges */
  fade: number;
};

export function dialHeight(viewportWidth: number): number {
  return viewportWidth < 640 ? 150 : 204;
}

export function dialLayout(width: number, height: number): DialLayout {
  const mobile = width < 640;
  const topY = mobile ? 40 : 50;
  const radius = clamp(width * (mobile ? 0.92 : 0.88), 300, 1500);
  // Rim distance between two days.
  const pitch = mobile ? 16 : width < 1024 ? 26 : 32;
  const step = pitch / radius;
  const byWidth = Math.asin(Math.min(1, width / 2 / radius));
  const byHeight = Math.acos(clamp(1 - (height - topY) / radius, -1, 1));
  const span = Math.max(step, Math.min(byWidth, byHeight));
  const dayLen = mobile ? 22 : 34;
  return {
    width,
    height,
    cx: width / 2,
    cy: topY + radius,
    radius,
    topY,
    step,
    span,
    half: Math.ceil(span / step),
    dayLen,
    labelRadius: radius - dayLen * KIND_LENGTH[3] - (mobile ? 9 : 12),
    rimRadius: radius + (mobile ? 7 : 9),
  };
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** A point on the wheel at `angle` and distance `r` from its centre. */
export function polar(angle: number, r: number, L: DialLayout): { x: number; y: number } {
  return { x: L.cx + r * Math.sin(angle), y: L.cy - r * Math.cos(angle) };
}

/** How far a tick moves along the rim when the position changes by one day. Used for drag mapping. */
export function pxPerTick(L: DialLayout): number {
  return L.radius * L.step;
}

export function tickLength(kind: TickKind, L: DialLayout): number {
  return L.dayLen * KIND_LENGTH[kind];
}

export function tickGeometry(o: number, L: DialLayout, kind: TickKind = 0): TickGeom | null {
  if (Math.abs(o) > L.half + 0.5) return null;
  const angle = o * L.step;
  const inner = L.radius - tickLength(kind, L);
  const a = polar(angle, L.radius, L);
  const b = polar(angle, inner, L);
  return {
    x1: a.x,
    y1: a.y,
    x2: b.x,
    y2: b.y,
    angle,
    u: angle / L.span,
    emphasis: Math.max(0, 1 - Math.abs(o)),
    fade: 1 - 0.94 * smoothstep(0.42, 1, Math.abs(angle) / L.span),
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

/** The visible index window for a position: [first, last], padded by one tick. */
export function visibleRange(position: number, L: DialLayout): [number, number] {
  return [Math.floor(position) - L.half - 1, Math.ceil(position) + L.half + 1];
}

/** Nearest tick index to a pointer, given the current position: the tick on the radius through the point. */
export function indexAtPoint(x: number, y: number, position: number, L: DialLayout): number {
  const angle = Math.atan2(x - L.cx, L.cy - y);
  return Math.round(position + angle / L.step);
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
