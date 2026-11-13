/** A tool's calls in a period split by outcome, and the agents (and "chat") that made them. */
export interface ToolCallOutcomes {
  calls: number;
  ok: number;
  refused: number;
  denied: number;
  failed: number;
  callers: string[];
}
