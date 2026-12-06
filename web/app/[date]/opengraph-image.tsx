import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { getDay } from "@/lib/api";
import { dateParts, isValidDate } from "@/lib/dates";
import { dialLayout, tickGeometry, tickInk } from "@/lib/dial/geometry";

export const alt = "A day in the history of humanity";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#fbfaf7";
const INK = "#111110";
const MUTED = "#6b6963";
const FAN_H = 200;

const fonts = Promise.all([
  readFile(join(process.cwd(), "assets/fonts/Geist-Medium.ttf")),
  readFile(join(process.cwd(), "assets/fonts/Literata-SemiBold.ttf")),
]);

/** The dial's fan, drawn as 2px rotated bars with the same geometry as the live dial. */
function Fan() {
  const L = dialLayout(size.width, FAN_H);
  const ticks = [];
  for (let o = -L.half; o <= L.half; o++) {
    const g = tickGeometry(o, L);
    if (!g) continue;
    const len = Math.hypot(g.x2 - g.x1, g.y2 - g.y1);
    ticks.push(
      <div
        key={o}
        style={{
          position: "absolute",
          left: Math.round(g.x1) - 1,
          top: Math.round(g.y1),
          width: 2,
          height: Math.round(len),
          background: INK,
          opacity: tickInk(g, 0),
          transformOrigin: "50% 0%",
          transform: `rotate(${(g.lean * 180) / Math.PI}deg)`,
        }}
      />,
    );
  }
  return (
    <div style={{ position: "absolute", left: 0, bottom: 0, width: size.width, height: FAN_H, display: "flex" }}>
      {ticks}
      <svg
        width="14"
        height="9"
        viewBox="0 0 14 9"
        style={{ position: "absolute", left: L.cx - 7, top: L.topY - 17 }}
      >
        <path d="M0 0H14L7 9Z" fill={INK} />
      </svg>
    </div>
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
        <div style={{ display: "flex", marginTop: 72, fontSize: 22, letterSpacing: 4, color: MUTED, textTransform: "uppercase" }}>
          HumanHistory
        </div>
        {p ? (
          <div style={{ display: "flex", alignItems: "flex-start", marginTop: 28, fontSize: 84, lineHeight: 1, letterSpacing: -3.5 }}>
            <span>{p.day}</span>
            <span style={{ fontSize: 30, marginTop: 10, marginLeft: 4, letterSpacing: 0 }}>{p.suffix}</span>
            <span style={{ marginLeft: 20, color: MUTED }}>of</span>
            <span style={{ marginLeft: 20 }}>{`${p.month}, ${p.year}`}</span>
          </div>
        ) : null}
        <div
          style={{
            display: "flex",
            maxWidth: 940,
            marginTop: 34,
            fontFamily: "Literata",
            fontSize: 50,
            lineHeight: 1.15,
            letterSpacing: -1,
            textAlign: "center",
            justifyContent: "center",
          }}
        >
          {title}
        </div>
        <Fan />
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
