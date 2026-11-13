import type { ToolCallOutcomes } from "./ToolCallOutcomes";

/** A tool's calls in a period, counted in the query. */
export interface ToolCallCount extends ToolCallOutcomes {
  tool: string;
}
