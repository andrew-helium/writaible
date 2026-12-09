/**
 * The WritAIble mark: a hand holding a pencil with a circuit on its barrel. It is drawn on a 64 by
 * 64 grid and runs off the lower right edge, so give it a frame that clips it.
 *
 * The browser tab icons (app/icon.svg, app/favicon.ico, app/apple-icon.png) are the same drawing.
 * Change them together.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <g transform="translate(34.3 29.5) rotate(40)">
        <rect x="-6" y="-22" width="12" height="37" fill="#2c5747" />
        <rect x="-6" y="-22" width="4" height="37" fill="#3f7562" />
        <polygon points="-6,15 6,15 0,28" fill="#cfdad3" />
        <polygon points="-2.3,23 2.3,23 0,28" fill="#1d2a24" />
        <rect x="-6" y="-28" width="12" height="6.5" rx="2" fill="#1d2a24" />
        <circle cx="0" cy="-24.8" r="1.6" fill="#7fe3c6" />
        <rect x="-6" y="-20.5" width="12" height="1.8" fill="#7fe3c6" />
        <path d="M1 -15.5 V-10.5 L3 -8.5 V-5" fill="none" stroke="#7fe3c6" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="1" cy="-15.5" r="1.5" fill="#7fe3c6" />
      </g>
      <path d="M16 52 q-4.5 3.6 -9 1.4" fill="none" stroke="#2c5747" strokeWidth="2" strokeLinecap="round" />
      <path d="M11 33 l1.4 3.6 3.6 1.4 -3.6 1.4 -1.4 3.6 -1.4 -3.6 -3.6 -1.4 3.6 -1.4z" fill="#3fb394" />
      <g fill="none" stroke="#1d2a24" strokeLinecap="round" strokeLinejoin="round">
        <path d="M49 31 L58 36 L68 48 V68 H46 L40 58 L38.5 48 L42 37 Z" fill="#1d2a24" strokeWidth="11" />
        <path d="M49 31.5 L37.5 29 L26.5 39.5" strokeWidth="11.6" />
        <path d="M47 52.5 L32 46.5" strokeWidth="12" />
        <path d="M45 60 L37 57" strokeWidth="11" />
      </g>
      <g fill="none" stroke="#f3e9d7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M49 31 L58 36 L68 48 V68 H46 L40 58 L38.5 48 L42 37 Z" fill="#f3e9d7" strokeWidth="8" />
        <path d="M49 31.5 L37.5 29 L26.5 39.5" strokeWidth="8.6" />
        <path d="M47 52.5 L32 46.5" strokeWidth="9" />
        <path d="M45 60 L37 57" strokeWidth="8" />
      </g>
      <path d="M31 42.8 L36.8 37.2 M34.8 42 L42 45" fill="none" stroke="#1d2a24" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
