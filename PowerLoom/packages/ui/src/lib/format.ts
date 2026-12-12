export function formatTokens(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(2)}M`;
  }

  return count >= 1_000 ? `${(count / 1_000).toFixed(1)}k` : String(count);
}

// Two decimals everywhere (user, 2026-10-18: $0.6916 next to $15.27 read unevenly); a cheap run under a cent says so
// instead of showing $0.00. A sum that includes a run counted at its token cost, because the provider reported no total for
// it, reads "≈ $0.35 (estimated)"; with no amount at all it is unknown.
export function formatUsd(amount: number | null, accountingComplete = true): string {
  if (amount === null) {
    return "Unknown";
  }

  const text = amount > 0 && amount < 0.01 ? "<$0.01" : `$${amount.toFixed(2)}`;

  return accountingComplete ? text : `≈ ${text} (estimated)`;
}

// What "estimated" means, for the tooltip of a cost in a table cell.
export const ESTIMATED_COST_NOTE = "Estimated: some runs are counted at their token cost, because the provider gave no final usage for them (an interrupted run), or include the sub-agents still running when a run hit its budget.";

// A cost for a narrow table cell: "≈ $0.35" when it includes estimated runs, with ESTIMATED_COST_NOTE as its tooltip instead of the words "(estimated)",
// which are too long for the column.
export function formatUsdCell(amount: number | null, accountingComplete = true): string {
  const text = formatUsd(amount);

  return accountingComplete || amount === null ? text : `≈ ${text}`;
}

// "1 run estimated", for a total that counts some runs at their token cost.
export function formatEstimatedRuns(count: number): string {
  return `${count} ${count === 1 ? "run" : "runs"} estimated`;
}

const MINUTE_SECONDS = 60;
const HOUR_SECONDS = 60 * MINUTE_SECONDS;
const DAY_SECONDS = 24 * HOUR_SECONDS;

// How long something took, in its two largest units: 35s, 1m 20s, 19h 23m, 1d 3h.
export function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);

  if (seconds >= DAY_SECONDS) {
    return `${Math.floor(seconds / DAY_SECONDS)}d ${Math.floor((seconds % DAY_SECONDS) / HOUR_SECONDS)}h`;
  }

  if (seconds >= HOUR_SECONDS) {
    return `${Math.floor(seconds / HOUR_SECONDS)}h ${Math.floor((seconds % HOUR_SECONDS) / MINUTE_SECONDS)}m`;
  }

  return seconds >= MINUTE_SECONDS ? `${Math.floor(seconds / MINUTE_SECONDS)}m ${seconds % MINUTE_SECONDS}s` : `${seconds}s`;
}

const AGE_UNITS = [
  { suffix: "d", ms: 24 * 60 * 60 * 1000 },
  { suffix: "h", ms: 60 * 60 * 1000 },
  { suffix: "m", ms: 60 * 1000 },
];

// How long ago, in the largest whole unit: 3d, 5h, 12m.
export function formatAge(ms: number): string {
  const unit = AGE_UNITS.find((candidate) => ms >= candidate.ms);

  return unit ? `${Math.floor(ms / unit.ms)}${unit.suffix}` : "<1m";
}

// A run's share is a split of a whole period's change, so it is finer than the provider's whole percents.
export function formatSharePercent(fraction: number): string {
  return `${(fraction * 100).toFixed(1)}%`;
}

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

// A 0–1 fraction as whole percent.
export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
  }

  if (bytes >= 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  return bytes >= 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${bytes} B`;
}

/** The text with its first letter in capitals, as every status pill words its label. */
export function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
