import type { UsageStore } from "@agenttools/usage";
import type { PowerLoomDb } from "@powerloom/db";
import { runCoordinationRecordOf } from "../coordination/coordinationRecord";
import type { RunPageData } from "../models/RunPageData";
import { loadConversationFacts } from "./conversationChain";
import { loadRun, loadRunUsage } from "./runDetail";
import { loadRunOutputs } from "./runOutputs";
import { loadRunAgentSessions } from "./runAgentSessions";
import { loadRunCaptures, loadRunFailureReports } from "./runReports";
import { runSessionsOf } from "./runSessions";
import { splitRunCostBySession } from "./sessionCostShares";
import { labelSessionModels } from "./sessionModelLabels";

// A run's page: null when the run isn't the vault's (every page shows only the vault picked at the top).
export async function loadRunPage(db: PowerLoomDb, usage: UsageStore, runId: number, vault: string): Promise<RunPageData | null> {
  const found = await loadRun(db, runId, vault);

  if (!found) {
    return null;
  }

  const { run, task } = found;
  const trace = await usage.trace(String(run.id));
  const runUsage = (await loadRunUsage(usage, run.id)) ?? undefined;

  return {
    run,
    task,
    usage: runUsage,
    trace,
    sessions: splitRunCostBySession(labelSessionModels(runSessionsOf(trace, run.outcome !== "running")), runUsage?.costUsd ?? null),
    conversation: await loadConversationFacts(db, usage, run),
    outputs: await loadRunOutputs(db, run),
    captures: await loadRunCaptures(db, run.id),
    reports: await loadRunFailureReports(db, run.id),
    agentSessions: await loadRunAgentSessions(db, usage, run.id),
    coordination: runCoordinationRecordOf(task?.data, run.id),
  };
}
