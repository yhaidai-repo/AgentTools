import type { DiagnosticToolCalls } from "./DiagnosticToolCalls";
import type { DiagnosticTrace } from "./DiagnosticTrace";
import type { LogEntryView } from "./LogEntryView";

/** One of the runs a problem report is about, with its trace, tool calls and the logs about it. */
export interface DiagnosticRun {
  id: string;
  stage: string;
  outcome: string;
  error: string | null;
  startedAt: Date;
  endedAt: Date | null;
  taskId: string | null;
  /** Null where traces aren't available. */
  trace: DiagnosticTrace | null;
  toolCalls: DiagnosticToolCalls;
  /** What the services logged about the run or its task since it started. */
  logs: LogEntryView[];
}
