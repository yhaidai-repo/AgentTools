import type { UsageStore } from "@agenttools/usage";
import { loadRunAgentSessions, type RunAgentSessionView } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import type { ExecutionCoordinationGroup } from "@/models/ExecutionCoordinationGroup";
import type { RunView } from "./views";

// The agent sessions of every run of an execution, not only of the run whose result is shown: one group per run that asked, in the runs' order,
// all read in one session query and one cost read (core's loadRunAgentSessions, which reads nothing for no runs). A run that asked nobody has no group.
export async function loadExecutionCoordination(db: PowerLoomDb, usage: UsageStore, runs: readonly RunView[]): Promise<ExecutionCoordinationGroup[]> {
  const callers = distinctRuns(runs);
  const sessionsByCaller = groupByCaller(await loadRunAgentSessions(db, usage, callers.map((caller) => caller.runId)));
  const groups = callers.map((caller) => ({ caller, agentSessions: sessionsByCaller.get(caller.runId) ?? [] }));

  return groups.filter((group) => group.agentSessions.length > 0);
}

// Each run once, in the order the runs first appear.
function distinctRuns(runs: readonly RunView[]): RunView[] {
  return [...new Map(runs.map((run) => [run.runId, run])).values()];
}

function groupByCaller(sessions: readonly RunAgentSessionView[]): Map<number, RunAgentSessionView[]> {
  const byCaller = new Map<number, RunAgentSessionView[]>();

  for (const session of sessions) {
    byCaller.set(session.parentRunId, [...(byCaller.get(session.parentRunId) ?? []), session]);
  }

  return byCaller;
}
