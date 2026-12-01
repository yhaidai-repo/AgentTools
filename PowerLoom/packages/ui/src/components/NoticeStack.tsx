import type { ReactNode } from "react";

// The top-right corner under the menu: the notices of every page stack here, the Update popup first (user request 2026-12-01).
export function NoticeStack({ children }: { children: ReactNode }) {
  return <div className="notice-stack">{children}</div>;
}
