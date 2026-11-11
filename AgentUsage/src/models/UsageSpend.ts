// What a period's runs cost, for a budget: the sum, and how many of the runs it counts as an estimate because the provider
// reported no total for them (a run stopped before its final usage came back).
export interface UsageSpend {
  costUsd: number;
  estimatedRuns: number;
}
