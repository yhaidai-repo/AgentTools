import { ContainerUsage } from "./ContainerUsage";
import { HttpRequestWatch } from "./HttpRequestWatch";
import { PerformanceSampler } from "./PerformanceSampler";
import { reportTargetOf } from "./reportTarget";
import type { ReportingService } from "./models/ReportingService";
import type { ResourceReading } from "./models/ResourceReading";
import type { ServiceMetrics } from "./models/ServiceMetrics";
import type { ServiceMetricsOptions } from "./models/ServiceMetricsOptions";

/** Starts this service's performance sampler: its HTTP requests and its container's memory and CPU, posted once a minute.
 *  Null when metrics are off for it (see reportTargetOf). */
export function startServiceMetrics(service: ReportingService, options: ServiceMetricsOptions = {}): ServiceMetrics | null {
  const target = reportTargetOf(options.env ?? process.env);

  if (!target) {
    return null;
  }

  const usage = new ContainerUsage();
  const watch = new HttpRequestWatch({
    started: (open) => noteOpenCalls(sampler, options, open),
    finished: (milliseconds) => sampler.record(milliseconds),
  });
  const sampler = new PerformanceSampler({ service, target, read: () => readWithProgress(usage, watch, options) });

  startWatch(watch, options);
  sampler.start();

  return {
    stop: async () => {
      watch.stop();
      await sampler.stop();
    },
  };
}

function startWatch(watch: HttpRequestWatch, options: ServiceMetricsOptions): void {
  if (options.timesRequests !== false) {
    watch.start();
  }
}

function noteOpenCalls(sampler: PerformanceSampler, options: ServiceMetricsOptions, open: number): void {
  if (options.inProgress === "requests") {
    sampler.noteInProgress(open);
  }
}

async function readWithProgress(usage: ContainerUsage, watch: HttpRequestWatch, options: ServiceMetricsOptions): Promise<ResourceReading> {
  const reading = await usage.read();

  return { ...reading, inProgress: inProgressNow(watch, options) };
}

function inProgressNow(watch: HttpRequestWatch, options: ServiceMetricsOptions): number | null {
  if (options.inProgress === "requests") {
    return watch.openCalls();
  }

  return options.inProgress ? options.inProgress() : null;
}
