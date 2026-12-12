import type { StoredTraceEvent } from "./StoredTraceEvent";
import type { SubAgentTurnTotals } from "./SubAgentTurnTotals";
import type { SubscriptionUsage } from "./SubscriptionUsage";
import type { TracePage } from "./TracePage";
import type { TraceQuery } from "./TraceQuery";
import type { UsageLabels } from "./UsageLabels";
import type { UsageQuery } from "./UsageQuery";
import type { UsageRecord } from "./UsageRecord";
import type { UsageSpend } from "./UsageSpend";
import type { UsageTotals } from "./UsageTotals";

// Storage for usage records and traces; Postgres and JSONL implementations ship with the module.
export interface UsageStore {
  saveRecord(record: UsageRecord): Promise<void>;
  appendTrace(events: StoredTraceEvent[]): Promise<void>;
  /** What the budget counts: the runs' cost, a run without a provider total at its token cost, or its reservation if larger, or $0 (see budgetCost). Never unknown. */
  costSince(from: Date, match: UsageLabels): Promise<number>;
  /** The same, with how many of the runs were estimates. */
  spendSince(from: Date, match: UsageLabels): Promise<UsageSpend>;
  /** The same for every agent at once (labels.agent), in one read; an agent without runs since `from` is not in the map. */
  spendByAgentSince(from: Date): Promise<Map<string, UsageSpend>>;
  totals(query: UsageQuery, groupBy: string): Promise<UsageTotals[]>;
  /** Omit limit for complete target-scoped enumeration; explicit limits are for presentation lists. */
  records(query: UsageQuery, limit?: number): Promise<UsageRecord[]>;
  /** The windows of one provider's subscription as its latest run since `from` saw them; empty when no run did. */
  latestSubscription(provider: string, from: Date): Promise<SubscriptionUsage[]>;
  /** With a sessionId, only the events of that sub-session (the run page loads a large trace session by session). */
  trace(runId: string, sessionId?: string): Promise<StoredTraceEvent[]>;
  /** The trace events that match, filtered, counted and paged by the store instead of read whole. */
  traceQuery(query: TraceQuery): Promise<TracePage>;
  /** The run's sub-agents' turns from its `sub_agent_turn` events, each sub-agent at its latest count, summed by the store. */
  subAgentTurns(runId: string): Promise<SubAgentTurnTotals>;
}
