import type { ItemPlan } from "@powerloom/core/src/models/ItemPlan";
import React from "react";
import { PbiFact } from "../pbi/PbiFact";
import { LateMark } from "./LateMark";
import { PlannedResult } from "./PlannedResult";
import { plannedTime } from "./plannedTime";

// A PBI's or task's dates in the saved schedule, on one line; nothing while the schedule holds no time for it.
export function PlannedDates({ plan }: { plan: ItemPlan | null }) {
  if (!plan) {
    return null;
  }

  const { dates, timeZone } = plan;

  return (
    <div className="hero-facts">
      <PbiFact label="Planned start"><span title="When implementation is planned to start">{plannedTime(dates.implementationStart, timeZone)}</span></PbiFact>
      <PbiFact label="Planned result"><PlannedResult dates={dates} timeZone={timeZone} /></PbiFact>
      {dates.late && <LateMark />}
      <span className="text-faint">Times in {timeZone}</span>
    </div>
  );
}
