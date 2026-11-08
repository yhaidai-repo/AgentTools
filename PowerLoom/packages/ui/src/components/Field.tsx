import type { ReactNode } from "react";

export function Field({ label, hint, problem, children }: { label: string; hint?: string; problem?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}{hint && <small>{hint}</small>}</span>
      {children}
      {problem && <span className="field-problem">{problem}</span>}
    </label>
  );
}
