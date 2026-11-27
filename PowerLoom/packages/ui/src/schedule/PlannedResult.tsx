import type { PlannedDates } from "@powerloom/core/src/models/PlannedDates";
import React from "react";
import { plannedTime } from "./plannedTime";

// The typical result, and in brackets the time it is there by in 8 cases of 10.
export function PlannedResult({ dates, timeZone }: { dates: PlannedDates; timeZone: string }) {
  return (
    <span>
      {plannedTime(dates.result, timeZone)}{" "}
      <span className="text-faint" title="8 times out of 10 the result is there by this time">(80 %: {plannedTime(dates.boundResult, timeZone)})</span>
    </span>
  );
}
