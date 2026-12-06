import { tickLabels, toUTC } from "../dates";
import {
  dialLayout,
  hairline,
  polar,
  snap,
  tickGeometry,
  tickInk,
  tickLength,
  type DialLayout,
  type TickKind,
} from "./geometry";

const SVG_NS = "http://www.w3.org/2000/svg";
const LABEL_SLOTS = 8;

/** Intro timing, in seconds: each tick grows for GROW, starting STAGGER later at the edge than at the centre. */
export const INTRO_GROW = 0.62;
export const INTRO_STAGGER = 0.42;
export const INTRO_LENGTH = INTRO_GROW + INTRO_STAGGER + 0.15;

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** expo.out, the page's ease, as a plain function. */
const expoOut = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

export type DialParts = {
  ticks: SVGGElement;
  labels: SVGGElement;
  rim?: SVGPathElement | null;
  fill?: SVGPathElement | null;
  nib?: SVGGElement | null;
  stem?: SVGPathElement | null;
  marker?: SVGPathElement | null;
  focus?: SVGRectElement | null;
};

/**
 * Imperative SVG renderer for the dial. React owns the <svg> element; this
 * class owns a fixed pool of <path>/<text> nodes and rewrites their attributes
 * only when the position, size or data changes. Only the ticks inside the
 * visible arc exist in the DOM, so the node count stays the same for 90 days
 * or 15,000. At rest nothing is redrawn.
 */
export class DialRenderer {
  layout: DialLayout;
  position = 0;
  /** Number of days on the dial. Ticks outside 0…count−1 are unwritten days, drawn faintly to finish the arc. */
  private count = 0;
  private kinds: TickKind[] = [];
  private labels: (string | null)[] = [];
  private paths: SVGPathElement[] = [];
  private texts: SVGTextElement[] = [];
  private dpr = 1;
  private stroke = 1;
  private dirty = true;
  private hover: number | null = null;
  private progress = 0;
  /** Seconds into the intro, or null when the dial is fully drawn. */
  private intro: number | null = null;

  constructor(
    private svg: SVGSVGElement,
    private parts: DialParts,
  ) {
    this.layout = dialLayout(1, 1);
  }

  setDates(dates: string[]) {
    this.count = dates.length;
    this.labels = tickLabels(dates);
    this.kinds = dates.map((d, i) => {
      const l = this.labels[i];
      if (l !== null) return /^\d{4}$/.test(l) ? 3 : 2;
      return toUTC(d).getUTCDay() === 1 ? 1 : 0;
    });
    this.dirty = true;
  }

  setSize(width: number, height: number, dpr = 1) {
    const L = (this.layout = dialLayout(width, height));
    this.dpr = dpr;
    this.stroke = hairline(dpr);
    this.svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

    const pool = L.half * 2 + 4;
    while (this.paths.length < pool) {
      const p = document.createElementNS(SVG_NS, "path");
      this.parts.ticks.appendChild(p);
      this.paths.push(p);
    }
    while (this.paths.length > pool) this.paths.pop()!.remove();
    while (this.texts.length < LABEL_SLOTS) {
      const t = document.createElementNS(SVG_NS, "text");
      t.setAttribute("text-anchor", "middle");
      this.parts.labels.appendChild(t);
      this.texts.push(t);
    }
    this.parts.ticks.setAttribute("stroke-width", String(r3(this.stroke)));

    const { rim, stem, marker, focus, fill } = this.parts;
    const cx = snap(L.cx, dpr, this.stroke);

    if (rim) {
      // The bezel's rim: one hairline arc above the ticks, fading out where the ticks do.
      const a = L.span + L.step;
      const p0 = polar(-a, L.rimRadius, L);
      const p1 = polar(a, L.rimRadius, L);
      rim.setAttribute(
        "d",
        `M${r2(p0.x)} ${r2(p0.y)}A${r2(L.rimRadius)} ${r2(L.rimRadius)} 0 0 1 ${r2(p1.x)} ${r2(p1.y)}`,
      );
      rim.setAttribute("stroke-width", String(r3(this.stroke)));
    }

    // The nib: a geometric pen point resting on the rim, joined to the centre tick by a hairline.
    const tip = snap(L.topY - (L.rimRadius - L.radius), dpr);
    const w = L.width < 640 ? 10 : 11;
    const h = L.width < 640 ? 15 : 17;
    const top = tip - h;
    const shoulder = top + h * 0.42;
    const hole = shoulder + 0.5;
    const hr = 1.5;
    const slit = hairline(dpr) / 2;
    if (marker) {
      marker.setAttribute(
        "d",
        [
          `M${r2(cx - w / 2)} ${r2(top)}H${r2(cx + w / 2)}V${r2(shoulder)}L${r2(cx)} ${r2(tip)}L${r2(cx - w / 2)} ${r2(shoulder)}Z`,
          `M${r2(cx - hr)} ${r2(hole)}a${hr} ${hr} 0 1 0 ${hr * 2} 0a${hr} ${hr} 0 1 0 ${-hr * 2} 0Z`,
          `M${r2(cx - slit)} ${r2(hole + hr + 0.5)}V${r2(tip - 2.5)}H${r2(cx + slit)}V${r2(hole + hr + 0.5)}Z`,
        ].join(""),
      );
    }
    if (stem) {
      stem.setAttribute("d", `M${r2(cx)} ${r2(tip)}V${r2(snap(L.topY, dpr))}`);
      stem.setAttribute("stroke-width", String(r3(this.stroke)));
    }
    // The detent swings the nib like a pendulum from its top edge, so the tip follows the passing tick.
    this.parts.nib?.setAttribute("data-origin", `${r2(cx)} ${r2(top)}`);
    if (fill) fill.setAttribute("stroke-width", String(r3(hairline(dpr, dpr < 1.5 ? 3 : 2))));
    if (focus) {
      // Keyboard focus draws a crisp window around the nib and the selected day.
      const fw = 30;
      const fy = snap(top - 7, dpr, this.stroke);
      const fb = snap(L.topY + tickLength(3, L) + 6, dpr, this.stroke);
      focus.setAttribute("x", String(r2(snap(cx - fw / 2, dpr, this.stroke))));
      focus.setAttribute("y", String(r2(fy)));
      focus.setAttribute("width", String(fw));
      focus.setAttribute("height", String(r2(fb - fy)));
    }
    this.dirty = true;
  }

  /** The point the nib swings around (SVG user units). */
  nibOrigin(): string {
    return this.parts.nib?.getAttribute("data-origin") ?? "0 0";
  }

  setPosition(p: number) {
    if (p !== this.position) {
      this.position = p;
      this.dirty = true;
    }
  }

  setHover(i: number | null) {
    if (i !== this.hover) {
      this.hover = i;
      this.dirty = true;
    }
  }

  /** Reading progress through the essay, 0…1: the selected tick thickens from the rim down as the reader goes. */
  setProgress(p: number) {
    const v = Math.round(clamp01(p) * 400) / 400;
    if (v !== this.progress) {
      this.progress = v;
      this.dirty = true;
    }
  }

  setIntro(t: number | null) {
    if (t !== this.intro) {
      this.intro = t;
      this.dirty = true;
    }
  }

  /** The x of a tick's rim end at the current position (for the readout). */
  tickX(i: number): number {
    const L = this.layout;
    return polar((i - this.position) * L.step, L.radius, L).x;
  }

  /** Redraw if anything changed since the last frame. */
  render(force = false) {
    if (!force && !this.dirty) return;
    this.dirty = false;

    const L = this.layout;
    const p = this.position;
    const dpr = this.dpr;
    const sw = this.stroke;
    const intro = this.intro;
    const base = Math.floor(p) - L.half - 1;
    let labelSlot = 0;
    let labelAlpha = 1;
    if (intro !== null) labelAlpha = clamp01((intro - 0.5) / 0.45);

    for (let k = 0; k < this.paths.length; k++) {
      const path = this.paths[k];
      const i = base + k;
      const outside = i < 0 || i >= this.count;
      const kind: TickKind = outside ? 0 : (this.kinds[i] ?? 0);
      const o = i - p;
      const g = tickGeometry(o, L, kind);
      if (!g) {
        path.setAttribute("visibility", "hidden");
        continue;
      }
      // Intro: ticks grow from the rim toward the centre, the centre first.
      let grow = 1;
      let inkIn = 1;
      if (intro !== null) {
        const local = clamp01((intro - (Math.abs(o) / L.half) * INTRO_STAGGER) / INTRO_GROW);
        grow = expoOut(local);
        inkIn = clamp01(local * 3);
      }
      // Whole-device-pixel endpoints keep near-vertical hairlines sharp on any DPR.
      const x1 = snap(g.x1, dpr, sw);
      const y1 = snap(g.y1, dpr);
      const x2 = snap(g.x1 + (g.x2 - g.x1) * grow, dpr, sw);
      const y2 = snap(g.y1 + (g.y2 - g.y1) * grow, dpr);
      let ink = tickInk(g, kind) * (outside ? 0.32 : 1);
      if (this.hover === i && !outside) ink = Math.max(ink, 0.9 * g.fade + 0.1);
      path.setAttribute("d", `M${r2(x1)} ${r2(y1)}L${r2(x2)} ${r2(y2)}`);
      path.setAttribute("stroke-opacity", String(r3(ink * inkIn)));
      path.setAttribute("visibility", "visible");

      const label = outside ? null : this.labels[i];
      if (label && labelSlot < this.texts.length && g.fade > 0.2) {
        const text = this.texts[labelSlot++];
        // Engraved along the bezel: centred on the tick's radius, set tangent to the rim.
        const at = polar(g.angle, L.labelRadius, L);
        text.textContent = label;
        text.setAttribute("x", "0");
        text.setAttribute("y", L.width < 640 ? "7" : "8");
        text.setAttribute("transform", `translate(${r2(at.x)} ${r2(at.y)}) rotate(${r2((g.angle * 180) / Math.PI)})`);
        text.setAttribute("opacity", String(r3(Math.min(1, g.fade * 1.1) * labelAlpha)));
        text.setAttribute("class", kind === 3 ? "dial-year" : "dial-month");
        text.setAttribute("visibility", "visible");
      }
    }
    for (let s = labelSlot; s < this.texts.length; s++) this.texts[s].setAttribute("visibility", "hidden");

    const { rim, fill } = this.parts;
    if (rim) rim.setAttribute("opacity", String(intro === null ? 1 : r3(clamp01((intro - 0.25) / 0.6))));

    if (fill) {
      const sel = Math.round(p);
      const atRest = Math.abs(p - sel) < 1e-3 && intro === null;
      if (atRest && sel >= 0 && sel < this.count && this.progress > 0) {
        const kind = this.kinds[sel] ?? 0;
        const cx = snap(L.cx, dpr, Number(fill.getAttribute("stroke-width")) || sw);
        const y0 = snap(L.topY, dpr);
        const y1 = snap(L.topY + tickLength(kind, L) * this.progress, dpr);
        fill.setAttribute("d", `M${r2(cx)} ${r2(y0)}V${r2(Math.max(y1, y0 + 1 / dpr))}`);
        fill.setAttribute("visibility", "visible");
      } else {
        fill.setAttribute("visibility", "hidden");
      }
    }
  }
}
