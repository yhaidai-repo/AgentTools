// The PowerLoom logo of app/icon.svg without its background square, for places that bring their own surface. It draws
// Management's colours; an app with its own logo colours sets the --mark-* variables (Flow does, in flow.css).
export function PowerLoomMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M17 14h22l11 11v9L39 45H28v8H17z" style={{ fill: "var(--mark-body, #a78bfa)" }} />
      <path d="M17 14h11v39H17z" style={{ fill: "var(--mark-stem, #7dd3fc)" }} />
      <path d="M28 24h10l3 4v3l-4 4h-9z" style={{ fill: "var(--bg, #07080b)" }} />
      <path d="M17 14h11v10z" style={{ fill: "var(--mark-light, #c4edff)" }} />
      <path d="M28 45l11-10v10z" style={{ fill: "var(--mark-shade, #7863c5)" }} />
    </svg>
  );
}
