import type { ReactNode } from "react";

// One labelled fact on a PBI's header line (the web app's and the Flow app's PBI pages).
export function PbiFact({ label, children }: { label: string; children: ReactNode }) {
  return <span className="fact"><b>{label}</b>{children}</span>;
}
