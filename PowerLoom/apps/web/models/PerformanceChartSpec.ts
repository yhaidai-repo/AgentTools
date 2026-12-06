/** A performance point's measured fields, one chart each. */
export type PerformanceField = "requestsPerMinute" | "averageLatencyMs" | "workingSetBytes" | "cpuPercent" | "inProgress";

export interface PerformanceChartSpec {
  title: string;
  field: PerformanceField;
  divisor: number;
  unit: string;
  color: string;
}
