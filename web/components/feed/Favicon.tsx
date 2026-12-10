"use client";

import { useState } from "react";

import { faviconUrl } from "@/lib/format";

/**
 * A source's 14px favicon through our own route, or its first letter. `letter` skips the fetch:
 * the landing sample names no real outlet. Decorative: the source's name is always beside it.
 */
export function Favicon({ domain, name, letter = false }: { domain: string; name: string; letter?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (letter || failed || !domain) {
    return (
      <span className="favicon favicon-letter" aria-hidden="true">
        {(name || domain.replace(/^www\./, "")).charAt(0)}
      </span>
    );
  }
  return (
    // A 14px third-party favicon: next/image would add a round trip through the optimizer for nothing.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="favicon"
      src={faviconUrl(domain)}
      alt=""
      width={14}
      height={14}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
