import type { UsageRecord } from "@agenttools/usage";

// What the note under a run's cost reads from its usage record.
export type RunCostFacts = Pick<UsageRecord, "costUsd" | "bookedCostUsd" | "accountingComplete" | "providerCostUsd">;
