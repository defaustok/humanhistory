import { describe, expect, it } from "vitest";

import {
  dialHeight,
  dialLayout,
  hairline,
  indexAtPoint,
  KIND_LENGTH,
  pxPerTick,
  smoothstep,
  snap,
  tickGeometry,
  tickInk,
  visibleRange,
  type TickKind,
} from "./geometry";

const desktop = dialLayout(1440, dialHeight(1440));
const mobile = dialLayout(390, dialHeight(390));
const len = (g: { x1: number; y1: number; x2: number; y2: number }) => Math.hypot(g.x2 - g.x1, g.y2 - g.y1);

describe("dialLayout", () => {
  it("shows about forty days on desktop and about two dozen on phones", () => {
    expect(desktop.half * 2 + 1).toBe(41);
    expect(mobile.half * 2 + 1).toBe(27);
    expect(dialLayout(800, 204).half).toBe(17);
  });
  it("keeps the dial shorter on phones", () => {
    expect(dialHeight(390)).toBeLessThan(dialHeight(1440));
  });
  it("puts the wheel's centre below the dial", () => {
    for (const L of [desktop, mobile]) {
      expect(L.cy).toBeGreaterThan(L.height);
      expect(L.cy - L.radius).toBeCloseTo(L.topY);
    }
  });
});

describe("tickGeometry", () => {
  it("draws the centre tick upright from the rim, emphasised and at full ink", () => {
    const g = tickGeometry(0, desktop)!;
    expect(g.x1).toBeCloseTo(desktop.cx);
    expect(g.x2).toBeCloseTo(desktop.cx);
    expect(g.angle).toBe(0);
    expect(g.emphasis).toBe(1);
    expect(tickInk(g, 0)).toBe(1);
    expect(g.y1).toBeCloseTo(desktop.topY);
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
      expect(a.angle).toBeCloseTo(-b.angle);
      expect(a.fade).toBeCloseTo(b.fade);
    }
  });

  it("is a true circular arc: every tick starts on the rim and points at the wheel's centre", () => {
    for (const L of [desktop, mobile]) {
      for (let o = -L.half; o <= L.half; o += 0.5) {
        const g = tickGeometry(o, L, 2)!;
        expect(Math.hypot(g.x1 - L.cx, g.y1 - L.cy)).toBeCloseTo(L.radius, 6);
        // The tick's direction is the radius: the cross product with (centre − rim end) is zero.
        const cross = (g.x2 - g.x1) * (L.cy - g.y1) - (g.y2 - g.y1) * (L.cx - g.x1);
        expect(Math.abs(cross)).toBeLessThan(1e-6);
      }
    }
  });

  it("spaces days at a constant angle, so the rim reads like an engraved scale", () => {
    for (let o = -desktop.half; o < desktop.half; o++) {
      const a = tickGeometry(o, desktop)!;
      const b = tickGeometry(o + 1, desktop)!;
      expect(b.angle - a.angle).toBeCloseTo(desktop.step, 10);
    }
    expect(pxPerTick(desktop)).toBeCloseTo(32);
    expect(pxPerTick(mobile)).toBeCloseTo(16);
  });

  it("fades monotonically toward the edges", () => {
    let prev = tickGeometry(0, desktop)!;
    for (let o = 1; o <= desktop.half; o++) {
      const g = tickGeometry(o, desktop)!;
      expect(g.fade).toBeLessThanOrEqual(prev.fade);
      expect(g.x1).toBeGreaterThan(prev.x1);
      expect(g.y1).toBeGreaterThan(prev.y1);
      prev = g;
    }
    expect(prev.fade).toBeLessThan(0.2);
  });

  it("has a structural hierarchy: year > month > week > day, in length and ink", () => {
    const kinds: TickKind[] = [0, 1, 2, 3];
    for (const o of [0, 4, 9]) {
      const gs = kinds.map((k) => tickGeometry(o, desktop, k)!);
      for (let k = 1; k < 4; k++) {
        expect(len(gs[k])).toBeGreaterThan(len(gs[k - 1]));
        if (o > 0) expect(tickInk(gs[k], kinds[k])).toBeGreaterThan(tickInk(gs[k - 1], kinds[k - 1]));
      }
    }
  });

  it("uses lengths for structure only: a day is the same length anywhere on the dial", () => {
    for (const o of [0, 0.5, 6, 15]) {
      expect(len(tickGeometry(o, desktop, 0)!)).toBeCloseTo(desktop.dayLen);
      expect(len(tickGeometry(o, desktop, 3)!)).toBeCloseTo(desktop.dayLen * KIND_LENGTH[3]);
    }
  });

  it("emphasises only the tick under the marker, fading out within one tick", () => {
    expect(tickGeometry(0.5, desktop)!.emphasis).toBeCloseTo(0.5);
    expect(tickGeometry(1, desktop)!.emphasis).toBe(0);
  });

  it("culls ticks beyond the visible arc", () => {
    expect(tickGeometry(desktop.half, desktop)).not.toBeNull();
    expect(tickGeometry(desktop.half + 0.6, desktop)).toBeNull();
    expect(tickGeometry(-(mobile.half + 0.6), mobile)).toBeNull();
  });

  it("fills the dial: the outermost tick reaches the screen edge or the bottom", () => {
    for (const L of [desktop, mobile, dialLayout(800, 204), dialLayout(2560, 204)]) {
      const g = tickGeometry(L.half, L)!;
      expect(g.x1 >= L.width - 1 || g.y1 >= L.height - 1).toBe(true);
    }
  });

  it("keeps the labels near the centre inside the dial", () => {
    for (const L of [desktop, mobile]) {
      expect(L.labelRadius).toBeLessThan(L.radius - L.dayLen * KIND_LENGTH[3]);
      const y = L.cy - L.labelRadius;
      expect(y + 12).toBeLessThanOrEqual(L.height - 30);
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

describe("pointer mapping", () => {
  it("finds the tick on the radius under the pointer", () => {
    const pos = 42;
    expect(indexAtPoint(desktop.cx, desktop.topY + 10, pos, desktop)).toBe(42);
    const g = tickGeometry(3, desktop)!;
    expect(indexAtPoint((g.x1 + g.x2) / 2, (g.y1 + g.y2) / 2, pos, desktop)).toBe(45);
    const h = tickGeometry(-8, desktop)!;
    expect(indexAtPoint((h.x1 + h.x2) / 2, (h.y1 + h.y2) / 2, pos, desktop)).toBe(34);
    // Anywhere along the same radius picks the same tick, even below its inner end.
    expect(indexAtPoint(h.x2 + (h.x2 - h.x1), h.y2 + (h.y2 - h.y1), pos, desktop)).toBe(34);
  });

  it("virtualises: the visible window has a fixed size whatever the position", () => {
    for (const p of [0, 10.4, 15000]) {
      const [a, b] = visibleRange(p, desktop);
      expect(b - a).toBeLessThanOrEqual(desktop.half * 2 + 3);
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
