import { agentRun } from "@powerloom/db";
import type { StoredTraceEvent, TraceQuery } from "@agenttools/usage";
import { eq } from "drizzle-orm";
import type { AgentDeps } from "../models/AgentDeps";

// A guard only: a task's chain ends at its agent's maxFailures or a budget stop long before this.
const MAX_CHAIN = 20;

// The events of a run and of the runs whose conversation it continued that match each filter, oldest run first, one list
// per filter: what the conversation did, e.g. the docs and pages it read, whichever run read them. The store reads only
// the events that match, and the chain is walked once however many filters there are.
export async function conversationTrace(deps: AgentDeps, runId: number, ...filters: Omit<TraceQuery, "runIds">[]): Promise<StoredTraceEvent[][]> {
  const runIds = (await conversationRunIds(deps, runId)).map(String);
  const pages = await Promise.all(filters.map((filter) => deps.usageStore.traceQuery({ ...filter, runIds })));

  return pages.map((page) => page.events);
}

async function conversationRunIds(deps: AgentDeps, runId: number): Promise<number[]> {
  const ids: number[] = [];
  let id: number | null = runId;

  while (id !== null && ids.length < MAX_CHAIN) {
    const [run] = await deps.db.select({ continuesRunId: agentRun.continuesRunId }).from(agentRun).where(eq(agentRun.id, id));

    ids.unshift(id);
    id = run?.continuesRunId ?? null;
  }

  return ids;
}
