import type { ToolCallOutcomes } from "./ToolCallOutcomes";

/** A tool's calls in a period, counted in the query. */
export interface ToolCallCount extends ToolCallOutcomes {
  tool: string;
  /** The kind of the access log rows of the tool (data_access.kind). */
  kind: string;
}
