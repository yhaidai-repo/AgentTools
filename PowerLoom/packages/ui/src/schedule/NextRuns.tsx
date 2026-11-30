"use client";

import { scheduleNextText } from "@powerloom/core/src/scheduleNextText";
import { useBrowserTimeZone } from "./useBrowserTimeZone";

interface NextRunsProps {
  cron: string;
  /** The zone the cron is read in: the vault's Work hours zone; null for an agent's cron without one (UTC). */
  timeZone: string | null;
  /** How many runs to list: one for a row, a few where the hours of a day should show. */
  count?: number;
  className?: string;
}

// "Next: Tue 09:00": the next times a schedule runs, on the viewer's clock (user request 2026-11-30: no page said when a
// schedule runs next). The server does not know the viewer's zone, so nothing shows until the page runs in the browser.
export function NextRuns({ cron, timeZone, count = 1, className = "next-runs" }: NextRunsProps) {
  const browserZone = useBrowserTimeZone();
  const text = browserZone === null ? "" : scheduleNextText(cron, timeZone, count, browserZone, new Date());

  return text === "" ? null : <span className={className}>{text}</span>;
}
