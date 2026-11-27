import type { ReactNode } from "react";

// Screen readers hear one status line; the blocks themselves are hidden from them.
export function SkeletonPage({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="page-loading">
      <p className="sr-only" role="status">Loading {label}…</p>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}
