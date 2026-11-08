// A clock, the glyph standing for "started" before how long ago an execution started. It is an image labelled "started", so
// a screen reader still reads "started 2d ago".
export function ClockIcon({ size = 12 }: { size?: number }) {
  return (
    <svg className="clock-icon" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="started">
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.8V8l2.2 1.4" />
    </svg>
  );
}
