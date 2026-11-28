import type { ItemPlan } from "@powerloom/core/src/models/ItemPlan";
import React from "react";
import { LocalTime } from "../components/LocalTime";
import { PbiFact } from "../pbi/PbiFact";
import { LateMark } from "./LateMark";
import { PlannedResult } from "./PlannedResult";

// A PBI's or task's dates in the saved schedule, on one line; nothing while the schedule holds no time for it.
export function PlannedDates({ plan }: { plan: ItemPlan | null }) {
  if (!plan) {
    return null;
  }

  const { dates } = plan;

  return (
    <div className="hero-facts">
      <PbiFact label="Planned start"><span title="When implementation is planned to start"><LocalTime date={dates.implementationStart} shows="planned" /></span></PbiFact>
      <PbiFact label="Planned result"><PlannedResult dates={dates} /></PbiFact>
      {dates.late && <LateMark />}
    </div>
  );
}
