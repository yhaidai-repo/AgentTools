// Shared with the Flow app: the run and usage formats live in packages/ui.
export { formatAge, formatDuration, formatSharePercent, formatTokens, formatUsd } from "@powerloom/ui";

// A stay in hours as people say it, in its two largest units: "1 d 10 h", "1 h 24 min", "12 min".
export function formatHours(hours: number): string {
  const minutes = Math.round(hours * 60);
  const days = Math.floor(minutes / 1440);
  const restHours = Math.floor((minutes % 1440) / 60);
  const restMinutes = minutes % 60;

  if (days > 0) {
    return restHours > 0 ? `${days} d ${restHours} h` : `${days} d`;
  }

  if (restHours > 0) {
    return restMinutes > 0 ? `${restHours} h ${restMinutes} min` : `${restHours} h`;
  }

  return minutes > 0 ? `${minutes} min` : "<1 min";
}

// Effort in work hours, at most one decimal: 2, 4.5. Not formatHours: 26 work hours aren't "1 d 2 h".
export function formatEffortHours(hours: number): string {
  return String(Math.round(hours * 10) / 10);
}

// The day of a YYYY-MM-DD date, for a chart's x axis: 2026-10-05 → 5.
export function formatDayOfMonth(day: string): string {
  return String(Number(day.slice(8, 10)));
}

// Two YYYY-MM-DD dates as a short span: "Oct 5 – 16", or "Sep 22 – Oct 3" across months.
export function formatDaySpan(first: string, last: string): string {
  const start = shortDay(first);
  const end = shortDay(last);

  return first.slice(0, 7) === last.slice(0, 7) ? `${start} – ${end.split(" ")[1]}` : `${start} – ${end}`;
}

function shortDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function average(total: number, count: number): number {
  return count > 0 ? total / count : 0;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  return bytes >= 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${bytes} B`;
}

// A 0–1 fraction as whole percent.
export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

