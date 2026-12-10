import { BRAND } from "@/lib/brand";

/**
 * The Glyphier mark: an open geometric G on an ink tile. The same geometry draws the PWA icons
 * (scripts/icons.mjs), so keep the two in step.
 */
export function BrandMark({ size = 20 }: { size?: number }) {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <rect width="20" height="20" rx="5.5" fill="var(--ink)" />
      <path
        d="M14.5 6.85A5.5 5.5 0 1 0 15.48 10.48H10.6"
        fill="none"
        stroke="var(--bg)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Brand({ size = 20 }: { size?: number }) {
  return (
    <span className="brand">
      <BrandMark size={size} />
      <span>{BRAND}</span>
    </span>
  );
}
