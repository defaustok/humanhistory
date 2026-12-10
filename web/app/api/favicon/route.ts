import { type NextRequest, NextResponse } from "next/server";

import { MAX_BYTES, RASTER, SAFE, WEEK, monogramSvg, normalizeDomain } from "@/lib/favicon";

/**
 * Source favicons, fetched server-side so a reader's browser never tells a third party which
 * outlets their feed links to. Anything unusable becomes a letter monogram, so the image never 404s.
 */

function monogram(domain: string | null) {
  return new NextResponse(monogramSvg(domain), {
    headers: { ...SAFE, "content-type": "image/svg+xml", "cache-control": `public, max-age=${WEEK}` },
  });
}

export async function GET(request: NextRequest) {
  const domain = normalizeDomain(request.nextUrl.searchParams.get("d"));
  if (!domain) return monogram(null);
  try {
    const upstream = await fetch(`https://icons.duckduckgo.com/ip3/${domain}.ico`, {
      next: { revalidate: WEEK },
      signal: AbortSignal.timeout(4000),
    });
    const type = (upstream.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (upstream.ok && RASTER.test(type)) {
      const body = await upstream.arrayBuffer();
      if (body.byteLength > 0 && body.byteLength <= MAX_BYTES) {
        return new NextResponse(body, {
          headers: { ...SAFE, "content-type": type, "cache-control": `public, max-age=${WEEK}, stale-while-revalidate=86400` },
        });
      }
    }
  } catch {
    // Timeouts and network errors fall through to the monogram.
  }
  return monogram(domain);
}
