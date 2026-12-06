import { tickLabels } from "../dates";
import { dialLayout, hairline, snap, tickGeometry, tickInk, type DialLayout, type TickKind } from "./geometry";

const SVG_NS = "http://www.w3.org/2000/svg";
const LABEL_SLOTS = 8;

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Imperative SVG renderer for the dial. React owns the <svg> element; this
 * class owns a fixed pool of <path>/<text> nodes and rewrites their attributes
 * only when the position, size or data changes. Only the ticks inside the
 * visible window exist in the DOM, so the node count stays the same for 90
 * days or 15,000. At rest nothing is redrawn.
 */
export class DialRenderer {
  layout: DialLayout;
  position = 0;
  /** Number of days on the dial. Ticks outside 0…count−1 are drawn faintly to finish the fan. */
  private count = 0;
  private kinds: TickKind[] = [];
  private labels: (string | null)[] = [];
  private paths: SVGPathElement[] = [];
  private texts: SVGTextElement[] = [];
  private dpr = 1;
  private stroke = 1;
  private dirty = true;

  constructor(
    private svg: SVGSVGElement,
    private gTicks: SVGGElement,
    private gLabels: SVGGElement,
    private marker?: SVGPathElement | null,
  ) {
    this.layout = dialLayout(1, 1);
  }

  setDates(dates: string[]) {
    this.count = dates.length;
    this.labels = tickLabels(dates);
    this.kinds = this.labels.map((l) => (l === null ? 0 : /^\d{4}$/.test(l) ? 2 : 1));
    this.dirty = true;
  }

  setSize(width: number, height: number, dpr = 1) {
    this.layout = dialLayout(width, height);
    this.dpr = dpr;
    this.stroke = hairline(dpr);
    this.svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const pool = this.layout.half * 2 + 6;
    while (this.paths.length < pool) {
      const p = document.createElementNS(SVG_NS, "path");
      this.gTicks.appendChild(p);
      this.paths.push(p);
    }
    while (this.paths.length > pool) this.paths.pop()!.remove();
    while (this.texts.length < LABEL_SLOTS) {
      const t = document.createElementNS(SVG_NS, "text");
      t.setAttribute("text-anchor", "middle");
      this.gLabels.appendChild(t);
      this.texts.push(t);
    }
    this.gTicks.setAttribute("stroke-width", String(round2(this.stroke)));
    if (this.marker) {
      // A small, exact triangle pointing at the centre tick.
      const cx = snap(this.layout.cx, dpr);
      const tip = snap(this.layout.topY - 7, dpr);
      const top = tip - 7;
      this.marker.setAttribute("d", `M${round2(cx - 5)} ${round2(top)}H${round2(cx + 5)}L${round2(cx)} ${round2(tip)}Z`);
    }
    this.dirty = true;
  }

  setPosition(p: number) {
    if (p !== this.position) {
      this.position = p;
      this.dirty = true;
    }
  }

  /** Redraw if anything changed since the last frame. */
  render(force = false) {
    if (!force && !this.dirty) return;
    this.dirty = false;

    const L = this.layout;
    const p = this.position;
    const dpr = this.dpr;
    const sw = this.stroke;
    const base = Math.floor(p) - L.half - 2;
    let labelSlot = 0;

    for (let k = 0; k < this.paths.length; k++) {
      const path = this.paths[k];
      const i = base + k;
      const outside = i < 0 || i >= this.count;
      const kind: TickKind = outside ? 0 : (this.kinds[i] ?? 0);
      const g = tickGeometry(i - p, L, kind);
      if (!g) {
        path.setAttribute("visibility", "hidden");
        continue;
      }
      // Whole-device-pixel endpoints keep near-vertical hairlines sharp on any DPR.
      const x1 = snap(g.x1, dpr, sw);
      const y1 = snap(g.y1, dpr);
      const x2 = snap(g.x2, dpr, sw);
      const y2 = snap(g.y2, dpr);
      const ink = tickInk(g, kind) * (outside ? 0.28 : 1);
      path.setAttribute("d", `M${round2(x1)} ${round2(y1)}L${round2(x2)} ${round2(y2)}`);
      path.setAttribute("stroke-opacity", String(Math.round(ink * 1000) / 1000));
      path.setAttribute("visibility", "visible");

      const label = outside ? null : this.labels[i];
      if (label && labelSlot < this.texts.length && g.fade > 0.2) {
        const text = this.texts[labelSlot++];
        const gap = 15;
        text.textContent = label;
        text.setAttribute("x", String(round2(snap(x2 - Math.sin(g.lean) * gap, dpr))));
        text.setAttribute("y", String(round2(snap(y2 + Math.cos(g.lean) * gap + 4, dpr))));
        text.setAttribute("opacity", String(Math.round(Math.min(1, g.fade * 1.1) * 1000) / 1000));
        text.setAttribute("class", kind === 2 ? "dial-year" : "dial-month");
        text.setAttribute("visibility", "visible");
      }
    }
    for (let s = labelSlot; s < this.texts.length; s++) this.texts[s].setAttribute("visibility", "hidden");
  }
}
