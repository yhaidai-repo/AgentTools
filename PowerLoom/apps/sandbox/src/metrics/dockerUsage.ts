import type { DockerUsage } from "./models/DockerUsage";
import type { StatsAnswer } from "./models/StatsAnswer";

// Memory the way `docker stats` shows it: the usage without the inactive file cache (cgroup v2's name first, v1's after).
export function dockerUsageOf(answer: unknown): DockerUsage | null {
  const { memory_stats: memory, cpu_stats: cpu } = (answer ?? {}) as StatsAnswer;
  const usage = memory?.usage;
  const cpuNanos = cpu?.cpu_usage?.total_usage;

  if (usage === undefined || cpuNanos === undefined) {
    return null;
  }

  const inactive = memory?.stats?.inactive_file ?? memory?.stats?.total_inactive_file ?? 0;

  return { memoryBytes: Math.max(usage - inactive, 0), cpuNanos };
}
