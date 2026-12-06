/** The fields of `GET /containers/{id}/stats` the metrics read; @types/dockerode knows only cgroup v1's names. */
export interface StatsAnswer {
  memory_stats?: { usage?: number; stats?: { inactive_file?: number; total_inactive_file?: number } };
  cpu_stats?: { cpu_usage?: { total_usage?: number } };
}
