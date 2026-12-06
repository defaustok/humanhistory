import { describe, expect, it } from "vitest";

import {
  dialHeight,
  dialLayout,
  hairline,
  indexAtX,
  pxPerTick,
  smoothstep,
  snap,
  tickGeometry,
  tickInk,
  visibleRange,
  xOf,
} from "./geometry";

const desktop = dialLayout(1440, dialHeight(1440));
const mobile = dialLayout(390, dialHeight(390));
const len = (g: { x1: number; y1: number; x2: number; y2: number }) => Math.hypot(g.x2 - g.x1, g.y2 - g.y1);

describe("dialLayout", () => {
  it("shows 41 ticks on desktop and 25 on mobile", () => {
    expect(desktop.half * 2 + 1).toBe(41);
    expect(mobile.half * 2 + 1).toBe(25);
    expect(dialLayout(800, 204).half).toBe(16);
  });
  it("keeps the dial shorter on phones", () => {
    expect(dialHeight(390)).toBeLessThan(dialHeight(1440));
  });
});

describe("tickGeometry", () => {
  it("draws the centre tick upright, emphasised and at full ink", () => {
    const g = tickGeometry(0, desktop)!;
    expect(g.x1).toBeCloseTo(desktop.cx);
    expect(g.x2).toBeCloseTo(desktop.cx);
    expect(g.lean).toBe(0);
    expect(g.emphasis).toBe(1);
    expect(tickInk(g, 0)).toBe(1);
    expect(g.y1).toBe(desktop.topY);
    expect(g.y2).toBeGreaterThan(g.y1);
  });

  it("is deterministic: the same input always gives the same tick", () => {
    expect(tickGeometry(3.25, desktop)).toEqual(tickGeometry(3.25, desktop));
  });

  it("is mirror-symmetric around the centre", () => {
    for (const o of [1, 3.5, 7, 12, 19]) {
      const a = tickGeometry(-o, desktop)!;
      const b = tickGeometry(o, desktop)!;
      expect(a.x1 - desktop.cx).toBeCloseTo(-(b.x1 - desktop.cx));
      expect(a.y1).toBeCloseTo(b.y1);
      expect(a.lean).toBeCloseTo(-b.lean);
      expect(a.fade).toBeCloseTo(b.fade);
    }
  });

  it("leans ticks outward, so they read as rays from a point below the screen", () => {
    const right = tickGeometry(10, desktop)!;
    const left = tickGeometry(-10, desktop)!;
    // the top end sits further out than the bottom end
    expect(right.x2).toBeLessThan(right.x1);
    expect(left.x2).toBeGreaterThan(left.x1);
    // lines extended downward meet below the dial
    const slope = (right.x2 - right.x1) / (right.y2 - right.y1);
    const yMeet = right.y1 + (desktop.cx - right.x1) / slope;
    expect(yMeet).toBeGreaterThan(desktop.height);
  });

  it("lean, drop and fade grow monotonically toward the edge", () => {
    let prev = tickGeometry(0, desktop)!;
    for (let o = 1; o <= desktop.half; o++) {
      const g = tickGeometry(o, desktop)!;
      expect(g.lean).toBeGreaterThan(prev.lean);
      expect(g.y1).toBeGreaterThan(prev.y1);
      expect(g.fade).toBeLessThanOrEqual(prev.fade);
      expect(g.x1).toBeGreaterThan(prev.x1);
      prev = g;
    }
    expect(prev.fade).toBeLessThan(0.2);
  });

  it("compresses spacing toward the edges (perspective)", () => {
    const near = xOf(1 / desktop.half, desktop) - xOf(0, desktop);
    const far = xOf(1, desktop) - xOf((desktop.half - 1) / desktop.half, desktop);
    expect(far).toBeLessThan(near);
  });

  it("has a clear hierarchy: year ticks > month ticks > day ticks, in length and ink", () => {
    for (const o of [0, 4, 9]) {
      const day = tickGeometry(o, desktop, 0)!;
      const month = tickGeometry(o, desktop, 1)!;
      const year = tickGeometry(o, desktop, 2)!;
      expect(len(month)).toBeGreaterThan(len(day));
      expect(len(year)).toBeGreaterThan(len(month));
      if (o > 0) {
        expect(tickInk(month, 1)).toBeGreaterThan(tickInk(day, 0));
        expect(tickInk(year, 2)).toBeGreaterThan(tickInk(month, 1));
      }
    }
  });

  it("emphasises only the tick under the marker, fading out within one tick", () => {
    expect(tickGeometry(0.5, desktop)!.emphasis).toBeCloseTo(0.5);
    expect(tickGeometry(1, desktop)!.emphasis).toBe(0);
    expect(len(tickGeometry(0, desktop)!)).toBeGreaterThan(len(tickGeometry(1, desktop)!));
  });

  it("culls ticks beyond the visible fan", () => {
    expect(tickGeometry(desktop.half, desktop)).not.toBeNull();
    expect(tickGeometry(desktop.half * 1.1, desktop)).toBeNull();
    expect(tickGeometry(-mobile.half * 1.1, mobile)).toBeNull();
  });

  it("keeps the longest ticks and their labels inside the dial", () => {
    for (const L of [desktop, mobile]) {
      for (let o = -L.half; o <= L.half; o++) {
        const g = tickGeometry(o, L, 2)!;
        expect(g.x1).toBeGreaterThanOrEqual(0);
        expect(g.x1).toBeLessThanOrEqual(L.width);
        expect(g.y2 + 15 + 4).toBeLessThanOrEqual(L.height);
      }
    }
  });
});

describe("pixel snapping", () => {
  it("centres odd-width strokes on a device pixel and even ones on a pixel edge", () => {
    expect(snap(10.3, 1, 1)).toBe(10.5);
    expect(snap(10.3, 2, 1)).toBe(10.5); // 2 device px wide → on an edge (21/2)
    expect(snap(10.2, 2, 1)).toBe(10);
    expect(snap(10.3, 1, 2)).toBe(10);
    expect(snap(7.49, 3, 1)).toBeCloseTo(22 / 3 + 0.5 / 3);
  });
  it("covers whole device pixels with the hairline", () => {
    expect(hairline(1)).toBe(1);
    expect(hairline(2)).toBe(1);
    expect(hairline(1.5) * 1.5).toBe(2); // 1.5 device px rounds up to 2
    expect(hairline(3) * 3).toBe(3);
  });
});

describe("drag mapping", () => {
  it("pxPerTick matches the spacing at the centre", () => {
    const ppt = pxPerTick(desktop);
    const eps = 1e-4;
    const derivative = (xOf(eps / desktop.half, desktop) - xOf(-eps / desktop.half, desktop)) / (2 * eps);
    expect(ppt).toBeCloseTo(derivative, 3);
  });

  it("finds the tick under the pointer", () => {
    const pos = 42;
    expect(indexAtX(desktop.cx, pos, desktop)).toBe(42);
    const g = tickGeometry(3, desktop)!;
    expect(indexAtX((g.x1 + g.x2) / 2, pos, desktop)).toBe(45);
    const h = tickGeometry(-8, desktop)!;
    expect(indexAtX((h.x1 + h.x2) / 2, pos, desktop)).toBe(34);
  });

  it("virtualises: the visible window has a fixed size whatever the position", () => {
    for (const p of [0, 10.4, 15000]) {
      const [a, b] = visibleRange(p, desktop);
      expect(b - a).toBeLessThanOrEqual(desktop.half * 2 + 5);
      expect(a).toBeLessThanOrEqual(p - desktop.half);
      expect(b).toBeGreaterThanOrEqual(p + desktop.half);
    }
  });
});

describe("smoothstep", () => {
  it("clamps and eases", () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5);
  });
});
