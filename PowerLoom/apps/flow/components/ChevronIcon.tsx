// A chevron pointing left or right, the glyph of the Executions card's pager buttons.
export function ChevronIcon({ direction, size = 14 }: { direction: "left" | "right"; size?: number }) {
  const path = direction === "left" ? "M10 3.5L5.5 8l4.5 4.5" : "M6 3.5L10.5 8 6 12.5";

  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}
