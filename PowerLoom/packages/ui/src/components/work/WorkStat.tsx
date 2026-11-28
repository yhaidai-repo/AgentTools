import type { ReactNode } from "react";

interface WorkStatProps {
  label: string;
  value: string;
  /** Small text after the value, e.g. "1 failed", "of $30". */
  note?: string;
  /** Good turns the value teal, warn breathes amber, error turns it rose. */
  tone?: "good" | "warn" | "error";
  /** What the number means, on hover. */
  hint?: string;
  /** Under the value, e.g. a meter. */
  children?: ReactNode;
}

// One number tile of a work header.
export function WorkStat({ label, value, note, tone, hint, children }: WorkStatProps) {
  return (
    <div className={`hero-stat${tone ? ` ${tone}` : ""}`} title={hint}>
      <div className="hero-stat-label">{label}</div>
      <div className="hero-stat-value">{value}{note && <small>{note}</small>}</div>
      {children}
    </div>
  );
}
