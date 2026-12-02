import type { DiagnosticTraceEvent } from "./DiagnosticTraceEvent";

/** A reported run's trace as a report carries it. */
export interface DiagnosticTrace {
  /** Every event the run recorded. */
  total: number;
  events: DiagnosticTraceEvent[];
  /** What of the trace isn't in `events`, and why. */
  leftOut: string[];
}
