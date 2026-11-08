import type { ItemDetail } from "@powerloom/core/src/models/ItemDetail";
import React from "react";
import { EstimateLine } from "../results/EstimateLine";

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
