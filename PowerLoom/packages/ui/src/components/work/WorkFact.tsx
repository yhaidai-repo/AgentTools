import type { ReactNode } from "react";

interface WorkFactProps {
  label: string;
  title?: string;
  children: ReactNode;
}

// One "Label value" fact of a work header.
export function WorkFact({ label, title, children }: WorkFactProps) {
  return (
    <span className="fact" title={title}>
      <b>{label}</b>
      {children}
    </span>
  );
}
