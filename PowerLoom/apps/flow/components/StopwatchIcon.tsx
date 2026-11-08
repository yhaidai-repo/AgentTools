// A stopwatch, the glyph standing for "took" before a finished execution's duration. It is an image labelled "took", so a
// screen reader still reads "took 1m 14s".
export function StopwatchIcon({ size = 12 }: { size?: number }) {
  return (
    <svg className="stopwatch-icon" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="took">
      <circle cx="8" cy="9.5" r="5" />
      <path d="M8 9.5V6.8M6.5 1.8h3M8 1.8v2.7M12.2 5l1-1" />
    </svg>
  );
}
