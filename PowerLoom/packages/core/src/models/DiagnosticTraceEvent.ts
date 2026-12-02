/** One event of a reported run's trace: a tool call with its input, a tool's result, the agent's text, an error. */
export interface DiagnosticTraceEvent {
  seq: number;
  at: Date;
  type: string;
  /** The tool's name for a call, else the type. */
  name: string;
  /** The event in one line, redacted and cut. */
  text: string;
}
