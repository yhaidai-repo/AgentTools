export function formatTokens(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(2)}M`;
  }

  return count >= 1_000 ? `${(count / 1_000).toFixed(1)}k` : String(count);
}

// Two decimals everywhere (user, 2026-10-18: $0.6916 next to $15.27 read unevenly); a cheap run under a cent says so
// instead of showing $0.00.
export function formatUsd(amount: number | null, accountingComplete = true): string {
  if (amount === null || !accountingComplete) {
    return "Unknown";
  }

  if (amount > 0 && amount < 0.01) {
    return "<$0.01";
  }

  return `$${amount.toFixed(2)}`;
}

export function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);

  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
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

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  return bytes >= 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${bytes} B`;
}
