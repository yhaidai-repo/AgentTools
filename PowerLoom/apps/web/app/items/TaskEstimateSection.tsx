import React from "react";
import type { ItemDetail } from "@/lib/pbiDetail";
import { EstimateLine } from "../pbis/[adoId]/EstimateLine";

// The latest estimate an agent recorded on a task without a PBI: both values, then why, like a PBI's.
export function TaskEstimateSection({ estimate }: { estimate: ItemDetail["estimate"] }) {
  if (!estimate) {
    return null;
  }

  return (
    <section className="card result-section">
      <h2>Estimate · {estimate.agent}</h2>
      <EstimateLine estimate={estimate} />
    </section>
  );
}
