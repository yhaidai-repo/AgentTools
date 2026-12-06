// KI-038: this app's requests, memory and CPU go into PowerLoom's performance history (Dashboard → Application). Only on
// the Node runtime: the metrics read node:http and the container's cgroup.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  const { startServiceMetrics } = await import("@powerloom/metrics");

  startServiceMetrics("config");
}
