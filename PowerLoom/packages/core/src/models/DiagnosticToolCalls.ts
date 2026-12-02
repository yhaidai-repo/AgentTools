import type { DiagnosticToolCall } from "./DiagnosticToolCall";

/** A reported run's tool call record: totals per tool and its latest calls. */
export interface DiagnosticToolCalls {
  total: number;
  failed: number;
  perTool: { tool: string; calls: number; failed: number }[];
  /** The latest calls, newest first. */
  calls: DiagnosticToolCall[];
  /** The older calls not in `calls`. */
  leftOut: number;
}
