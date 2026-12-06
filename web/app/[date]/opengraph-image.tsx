import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { getDay } from "@/lib/api";
import { dateParts, isValidDate } from "@/lib/dates";
import { dialLayout, polar, tickGeometry, tickInk, type TickKind } from "@/lib/dial/geometry";

export const alt = "A day in the history of humanity";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#fbfaf7";
const INK = "#141413";
const MUTED = "#6b6963";
const DIAL_H = 232;

const fonts = Promise.all([
  readFile(join(process.cwd(), "assets/fonts/Geist-Medium.ttf")),
  readFile(join(process.cwd(), "assets/fonts/Literata-SemiBold.ttf")),
]);

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The nib, as on the page: a pentagon with a breather hole and a slit, tip at (0, 0). */
function nibPath(cx: number, tip: number, w: number, h: number): string {
  const top = tip - h;
  const shoulder = top + h * 0.42;
  const hole = shoulder + (0.5 * h) / 15;
  const hr = (1.5 * h) / 15;
  const slit = (0.5 * h) / 15;
  return [
    `M${r2(cx - w / 2)} ${r2(top)}H${r2(cx + w / 2)}V${r2(shoulder)}L${r2(cx)} ${r2(tip)}L${r2(cx - w / 2)} ${r2(shoulder)}Z`,
    `M${r2(cx - hr)} ${r2(hole)}a${r2(hr)} ${r2(hr)} 0 1 0 ${r2(hr * 2)} 0a${r2(hr)} ${r2(hr)} 0 1 0 ${r2(-hr * 2)} 0Z`,
    `M${r2(cx - slit)} ${r2(hole + hr + slit)}V${r2(tip - (2.5 * h) / 15)}H${r2(cx + slit)}V${r2(hole + hr + slit)}Z`,
  ].join("");
}

/**
 * The dial's bezel with the same geometry as the live page: ticks on one
 * circle, a Monday rhythm and a month mark, the rim, and the nib on the day.
 */
function Bezel({ date }: { date: string | null }) {
  const L = dialLayout(size.width, DIAL_H);
  const day = date ? Number(date.slice(8, 10)) : 15;
  const weekday = date ? new Date(`${date}T00:00:00Z`).getUTCDay() : 3;
  const ticks = [];
  for (let o = -L.half; o <= L.half; o++) {
    const dom = day + o; // day of the month at this offset (approximate across months, fine for a picture)
    const kind: TickKind = dom === 1 ? 2 : (((weekday + o) % 7) + 7) % 7 === 1 ? 1 : 0;
    const g = tickGeometry(o, L, kind);
    if (!g) continue;
    ticks.push(
      <path
        key={o}
        d={`M${r2(g.x1)} ${r2(g.y1)}L${r2(g.x2)} ${r2(g.y2)}`}
        stroke={INK}
        strokeWidth={o === 0 ? 2.5 : 2}
        strokeOpacity={r2(tickInk(g, kind))}
      />,
    );
  }
  const a = L.span * 0.8;
  const p0 = polar(-a, L.rimRadius, L);
  const p1 = polar(a, L.rimRadius, L);
  const tip = L.topY - (L.rimRadius - L.radius);
  return (
    <svg
      width={size.width}
      height={DIAL_H}
      viewBox={`0 0 ${size.width} ${DIAL_H}`}
      style={{ position: "absolute", left: 0, bottom: 0 }}
    >
      <path
        d={`M${r2(p0.x)} ${r2(p0.y)}A${r2(L.rimRadius)} ${r2(L.rimRadius)} 0 0 1 ${r2(p1.x)} ${r2(p1.y)}`}
        stroke={INK}
        strokeOpacity={0.16}
        strokeWidth={1.5}
        fill="none"
      />
      {ticks}
      <path d={`M${L.cx} ${r2(tip)}V${L.topY}`} stroke={INK} strokeOpacity={0.5} strokeWidth={1.5} />
      <path d={nibPath(L.cx, tip, 15, 22)} fill={INK} fillRule="evenodd" />
    </svg>
  );
}

export default async function Image({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  const day = isValidDate(date) ? await getDay(date).catch(() => null) : null;
  const [geist, literata] = await fonts;

  const p = day ? dateParts(day.date) : null;
  const title = day?.title ?? "A day in the history of humanity";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          background: BG,
          color: INK,
          fontFamily: "Geist",
          position: "relative",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", marginTop: 62, fontSize: 21, color: INK, letterSpacing: -0.2 }}>
          <svg width="12" height="18" viewBox="0 0 10 15" style={{ marginRight: 12 }}>
            <path d={nibPath(5, 15, 10, 15)} fill={INK} fillRule="evenodd" />
          </svg>
          HumanHistory
        </div>
        {p ? (
          <div style={{ display: "flex", alignItems: "flex-start", marginTop: 30, fontSize: 80, lineHeight: 1, letterSpacing: -3.4 }}>
            <span>{p.day}</span>
            <span style={{ fontSize: 29, marginTop: 9, marginLeft: 3, letterSpacing: 0 }}>{p.suffix}</span>
            <span style={{ marginLeft: 18, color: MUTED }}>of</span>
            <span style={{ marginLeft: 18 }}>{`${p.month}, ${p.year}`}</span>
          </div>
        ) : null}
        <div
          style={{
            display: "flex",
            maxWidth: 900,
            marginTop: 30,
            fontFamily: "Literata",
            fontSize: 52,
            lineHeight: 1.12,
            letterSpacing: -1.1,
            textAlign: "center",
            justifyContent: "center",
          }}
        >
          {title}
        </div>
        <Bezel date={day?.date ?? null} />
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Geist", data: geist, weight: 500, style: "normal" },
        { name: "Literata", data: literata, weight: 600, style: "normal" },
      ],
    },
  );
}
