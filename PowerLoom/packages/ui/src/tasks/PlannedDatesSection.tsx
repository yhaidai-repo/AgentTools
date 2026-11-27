import type { ItemPlan } from "@powerloom/core/src/models/ItemPlan";
import React from "react";
import { PlannedDates } from "../schedule/PlannedDates";

// A task's own place in the saved schedule, next to its estimate.
export function PlannedDatesSection({ plan }: { plan: ItemPlan | null }) {
  if (!plan) {
    return null;
  }

  return (
    <section className="card result-section">
      <h2>Schedule</h2>
      <PlannedDates plan={plan} />
    </section>
  );
}
