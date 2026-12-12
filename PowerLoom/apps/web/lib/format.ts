// Shared with the Flow and Configuration apps: the run, usage and size formats live in packages/ui.
export { formatAge, formatBytes, formatDuration, formatEstimatedRuns, ESTIMATED_COST_NOTE, formatSharePercent, formatTokens, formatUsd, formatUsdCell, formatHours, formatPercent } from "@powerloom/ui";

// Effort in work hours, at most one decimal: 2, 4.5. Not formatHours: 26 work hours aren't "1 d 2 h".
export function formatEffortHours(hours: number): string {
  return String(Math.round(hours * 10) / 10);
}

// The day of a YYYY-MM-DD date, for a chart's x axis: 2026-10-05 → 5.
export function formatDayOfMonth(day: string): string {
  return String(Number(day.slice(8, 10)));
}

// Two YYYY-MM-DD dates as a short span: "Oct 5 – 16", or "Sep 22 – Oct 3" across months; one day for the same two.
export function formatDaySpan(first: string, last: string): string {
  const start = shortDay(first);
  const end = shortDay(last);

  if (first === last) {
    return start;
  }

  return first.slice(0, 7) === last.slice(0, 7) ? `${start} – ${end.split(" ")[1]}` : `${start} – ${end}`;
}

function shortDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function average(total: number, count: number): number {
  return count > 0 ? total / count : 0;
}

