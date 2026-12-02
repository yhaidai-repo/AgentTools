/** One recorded tool call of a run: its name and outcome, never its input. */
export interface ToolCallRow {
  at: Date;
  runId: number;
  agentId: string;
  tool: string;
  ok: boolean;
  durationMs: number;
  error: string | null;
}
