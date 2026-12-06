/** A number from a cgroup "key value" file (memory.stat, cpu.stat), or null when the key is missing. */
export function keyedStat(text: string, key: string): number | null {
  const line = text.split("\n").find((entry) => entry.startsWith(`${key} `));
  const value = line === undefined ? Number.NaN : Number(line.slice(key.length + 1).trim());

  return Number.isFinite(value) ? value : null;
}

// The container's memory the way `docker stats` counts it: memory.current without the inactive file cache, which the
// kernel gives back under pressure.
export function memoryInUse(currentText: string, statText: string): number | null {
  const current = Number(currentText.trim());

  if (!Number.isFinite(current)) {
    return null;
  }

  return Math.max(current - (keyedStat(statText, "inactive_file") ?? 0), 0);
}
