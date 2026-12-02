/** One tool call of a reported run: its outcome, never its input (the trace has that). */
export interface DiagnosticToolCall {
  at: Date;
  tool: string;
  outcome: "ok" | "error";
  durationMs: number;
  error: string | null;
}
