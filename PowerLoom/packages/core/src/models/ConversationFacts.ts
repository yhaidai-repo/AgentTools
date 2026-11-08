// A run that continued an earlier run's conversation, or was continued by a later one: the neighbours and the whole
// conversation's cost (null when some run's accounting is incomplete).
export interface ConversationFacts {
  continuesRunId: number | null;
  continuedByRunId: number | null;
  runs: number;
  totalCostUsd: number | null;
}
