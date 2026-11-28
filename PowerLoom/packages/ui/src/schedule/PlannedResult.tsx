import type { PlannedDates } from "@powerloom/core/src/models/PlannedDates";
import React from "react";
import { LocalTime } from "../components/LocalTime";

// The typical result, and in brackets the time it is there by in 8 cases of 10.
export function PlannedResult({ dates }: { dates: PlannedDates }) {
  return (
    <span>
      <LocalTime date={dates.result} shows="planned" />{" "}
      <span className="text-faint" title="8 times out of 10 the result is there by this time">(80 %: <LocalTime date={dates.boundResult} shows="planned" />)</span>
    </span>
  );
}
