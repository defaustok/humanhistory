"use client";

import NumberFlow from "@number-flow/react";

import { capCount } from "@/lib/format";

/**
 * A right-aligned mono count that rolls when it changes (NumberFlow), capped at "99+".
 * Renders nothing at zero. `label` is the screen-reader text ("4 unread").
 */
export function Count({ value, label }: { value: number; label?: string }) {
  if (!value || value < 1) return null;
  const { value: shown, plus } = capCount(value);
  return (
    <span className="count">
      <span aria-hidden="true">
        <NumberFlow value={shown} suffix={plus ? "+" : ""} />
      </span>
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}
