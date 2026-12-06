/**
 * The pen nib, the site's one mark: the same geometry as the dial's marker
 * (a pentagon with a breather hole and a slit), as an inline glyph.
 */
export function Nib({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 10 15" aria-hidden="true" focusable="false">
      <path
        fillRule="evenodd"
        fill="currentColor"
        d="M0 0H10V6.3L5 15L0 6.3ZM3.5 6.8a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0ZM4.5 8.8V12.5H5.5V8.8Z"
      />
    </svg>
  );
}
