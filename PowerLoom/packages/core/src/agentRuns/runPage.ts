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
import { loadRunTraceTail, loadRunTurnLimits } from "./runTraceTail";
import { splitRunCostBySession } from "./sessionCostShares";
import { labelSessionModels } from "./sessionModelLabels";

// A run's page: null when the run isn't the vault's (every page shows only the vault picked at the top).
export async function loadRunPage(db: PowerLoomDb, usage: UsageStore, runId: number, vault: string): Promise<RunPageData | null> {
  const found = await loadRun(db, runId, vault);

  if (!found) {
    return null;
  }

  const { run, task } = found;
  const [{ events: trace, total: totalEvents }, turnLimits, runUsage, conversation, outputs, captures, reports, agentSessions] = await Promise.all([
    loadRunTraceTail(usage, run.id),
    loadRunTurnLimits(usage, run.id),
    loadRunUsage(usage, run.id),
    loadConversationFacts(db, usage, run),
    loadRunOutputs(db, run),
    loadRunCaptures(db, run.id),
    loadRunFailureReports(db, run.id),
    loadRunAgentSessions(db, usage, run.id),
  ]);

  return {
    run,
    task,
    usage: runUsage ?? undefined,
    trace,
    totalEvents,
    turnLimits,
    sessions: splitRunCostBySession(labelSessionModels(runSessionsOf(trace, run.outcome !== "running")), runUsage?.costUsd ?? null),
    conversation,
    outputs,
    captures,
    reports,
    agentSessions,
    coordination: runCoordinationRecordOf(task?.data, run.id),
  };
}
