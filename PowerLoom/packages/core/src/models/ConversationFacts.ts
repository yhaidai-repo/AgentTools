// A run that continued an earlier run's conversation, or was continued by a later one: the neighbours and the whole
// conversation's cost (a run without a provider total counts at its token cost: isCostEstimated).
export interface ConversationFacts {
  continuesRunId: number | null;
  continuedByRunId: number | null;
  runs: number;
  totalCostUsd: number;
  isCostEstimated: boolean;
}
