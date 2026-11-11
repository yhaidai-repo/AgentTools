import type { UsageStore } from "@agenttools/usage";
import { agentRun, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { AgentRunRow } from "../models/AgentRunRow";
import type { ConversationFacts } from "../models/ConversationFacts";

// A guard only: a task's chain ends at its agent's maxFailures or a budget stop long before this.
const MAX_CHAIN = 50;

// The runs of one conversation, oldest first: the runs this one continued, itself, and the runs that continued it
// (user decision 2026-10-19: links both ways and what the whole conversation cost).
export async function conversationChain(db: PowerLoomDb, run: AgentRunRow): Promise<AgentRunRow[]> {
  return [...(await earlierRuns(db, run)), run, ...(await laterRuns(db, run))];
}

// The run's place in its conversation; null for a run that neither continued nor was continued.
export async function loadConversationFacts(db: PowerLoomDb, usage: UsageStore, run: AgentRunRow): Promise<ConversationFacts | null> {
  const chain = await conversationChain(db, run);

  if (chain.length === 1) {
    return null;
  }

  const next = chain[chain.indexOf(run) + 1];

  return { continuesRunId: run.continuesRunId, continuedByRunId: next?.id ?? null, runs: chain.length, ...(await conversationCost(usage, chain)) };
}

// The conversation's cost: the runs' costs added, those without a provider total at their token cost (isCostEstimated).
export async function conversationCost(usage: UsageStore, chain: AgentRunRow[]): Promise<{ totalCostUsd: number; isCostEstimated: boolean }> {
  const records = await usage.records({ from: new Date(0), runIds: chain.map((run) => String(run.id)) });

  return { totalCostUsd: records.reduce((sum, record) => sum + record.costUsd, 0), isCostEstimated: records.some((record) => record.accountingComplete === false) };
}

async function earlierRuns(db: PowerLoomDb, run: AgentRunRow): Promise<AgentRunRow[]> {
  const runs: AgentRunRow[] = [];
  let id = run.continuesRunId;

  while (id !== null && runs.length < MAX_CHAIN) {
    const [earlier] = await db.select().from(agentRun).where(eq(agentRun.id, id));

    runs.unshift(...(earlier ? [earlier] : []));
    id = earlier?.continuesRunId ?? null;
  }

  return runs;
}

async function laterRuns(db: PowerLoomDb, run: AgentRunRow): Promise<AgentRunRow[]> {
  const runs: AgentRunRow[] = [];
  let id: number | null = run.id;

  while (id !== null && runs.length < MAX_CHAIN) {
    const [later] = await db.select().from(agentRun).where(eq(agentRun.continuesRunId, id));

    runs.push(...(later ? [later] : []));
    id = later?.id ?? null;
  }

  return runs;
}
