import type { TaskCoordinationRecord } from "@powerloom/core";
import { CoordinationRecordLists, RunAgentSessions, agentColorOf, agentLabelOf, type AgentColorSource, type RunEventsLoader } from "@powerloom/ui";
import type { CSSProperties } from "react";
import Link from "next/link";
import { runHrefs } from "@/lib/runHrefs";
import { taskUrl } from "@/lib/webUrl";
import type { CoordinationWorker } from "@/models/CoordinationWorker";
import type { ExecutionCoordinationGroup } from "@/models/ExecutionCoordinationGroup";
import { ExecutionWorkers } from "./ExecutionWorkers";

// The execution's workers and where each stands (ExecutionWorkers), the checklist and decisions its tasks keep, one card per task, then
// who the execution's runs asked (start_agent, send_to_agent) and what was said: one card per run that asked, in the runs' order, in its
// agent's colour with a link to the run, holding its conversations as the run page shows them. Nothing when there is no worker, no record
// and no run asked anybody. With `loadRunEvents` each message folds the worker's own trace under it.
export function ExecutionCoordination({ executionId, workers, records, groups, agentColors, loadRunEvents }: { executionId: string; workers: CoordinationWorker[]; records: TaskCoordinationRecord[]; groups: ExecutionCoordinationGroup[]; agentColors: readonly AgentColorSource[]; loadRunEvents?: RunEventsLoader }) {
  if (workers.length === 0 && records.length === 0 && groups.length === 0) {
    return null;
  }

  return (
    <section className="exec-section">
      <h2>Coordination</h2>
      <ExecutionWorkers executionId={executionId} workers={workers} agents={agentColors} />
      {records.map((task) => <RecordCard key={task.taskId} task={task} />)}
      {groups.map((group) => <CallerCard key={group.caller.runId} group={group} agentColors={agentColors} loadRunEvents={loadRunEvents} />)}
    </section>
  );
}

function RecordCard({ task }: { task: TaskCoordinationRecord }) {
  return (
    <article className="card">
      <header className="run-result-head">
        <Link href={taskUrl(task.taskId)}>{task.taskId}</Link>
        <span className="muted">{task.taskTitle}</span>
      </header>
      <CoordinationRecordLists record={task.record} hrefs={runHrefs} />
    </article>
  );
}

function CallerCard({ group, agentColors, loadRunEvents }: { group: ExecutionCoordinationGroup; agentColors: readonly AgentColorSource[]; loadRunEvents?: RunEventsLoader }) {
  const { caller, agentSessions } = group;

  return (
    <article className="card run-result" style={{ "--agent-color": agentColorOf(agentColors, caller.agent) } as CSSProperties}>
      <header className="run-result-head">
        <code>{agentLabelOf(agentColors, caller.agent)}</code>
        <Link href={caller.runUrl}>{`RUN-${caller.runId}`}</Link>
        <span className="muted">{caller.taskTitle}</span>
      </header>
      <RunAgentSessions agentSessions={agentSessions} hrefs={runHrefs} loadRunEvents={loadRunEvents} isLive={caller.outcome === "running"} agents={agentColors} />
    </article>
  );
}
