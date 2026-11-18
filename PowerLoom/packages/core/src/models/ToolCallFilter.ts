export type ToolCallOutcome = "ok" | "error" | "any";

// What a read of the tool call record is limited to; everything left out is not a limit.
export interface ToolCallFilter {
  vault: string;
  since: Date;
  tool?: string;
  agent?: string;
  runId?: number;
  outcome?: ToolCallOutcome;
}
