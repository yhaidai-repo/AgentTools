"use client";

import { isNearBudget } from "@powerloom/core/src/agentStats/budget";
import { formatEstimatedRuns, formatUsd } from "../lib/format";
import { DailyUtcClock } from "./DailyUtcClock";

// Today's spending against a daily budget, and when the budget day ends (00:00 UTC, shown in the viewer's time zone).
export function DailyBudgetStatus({ spentUsd, limitUsd, estimatedRuns = 0 }: { spentUsd: number; limitUsd: number; estimatedRuns?: number }) {
  const isNearLimit = isNearBudget(spentUsd, limitUsd);

  return (
    <span className="muted">
      Used today: <strong className={isNearLimit ? "result-error" : undefined}>{formatUsd(spentUsd)}</strong> of {formatUsd(limitUsd)}{estimatedRuns > 0 && ` (${formatEstimatedRuns(estimatedRuns)})`}.
      Resets at <DailyUtcClock utcHour={0} />.
    </span>
  );
}
