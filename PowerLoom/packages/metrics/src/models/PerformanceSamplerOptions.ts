import type { ReportingService } from "./ReportingService";
import type { ReportTarget } from "./ReportTarget";
import type { ResourceReading } from "./ResourceReading";

export interface PerformanceSamplerOptions {
  service: ReportingService;
  target: ReportTarget;
  /** Read once a minute, just before the minutes are sent. */
  read: () => Promise<ResourceReading>;
  fetch?: typeof fetch;
  now?: () => number;
  log?: Pick<Console, "warn" | "log">;
}
