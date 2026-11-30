import { ResultBlock, agentColorOf, agentLabelOf, formatDuration, LocalTime, type AgentColorSource, type RunEventsLoader } from "@powerloom/ui";
import type { CSSProperties } from "react";
import type { ResultVersion, TaskCoordinationRecord } from "@powerloom/core";
import { readExecutionCoordinationRecords, versionKey } from "@powerloom/core";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import Link from "next/link";
import { loadRunEvents } from "@/app/runs/[id]/actions";
import { getDb } from "@/lib/db";
import { loadExecutionCoordination } from "@/lib/executionCoordination";
import { loadExecutionResults, type TaskResults } from "@/lib/executionResults";
import { loadExecutionWorkers } from "@/lib/executionWorkers";
import { loadResult } from "@/lib/itemPage";
import { estimateText, shownResultOf } from "@/lib/runResult";
import { areAllRunVersions, selectedRun, versionOfRun } from "@/lib/runTabs";
import { taskHrefs } from "@/lib/taskHrefs";
import { getUsageStore } from "@/lib/usage";
import { resultAnchor } from "@/lib/webUrl";
import type { RunView } from "@/lib/views";
import type { CoordinationWorker } from "@/models/CoordinationWorker";
import type { ExecutionCoordinationGroup } from "@/models/ExecutionCoordinationGroup";
import { ExecutionCoordination } from "./ExecutionCoordination";
import { RunTabs } from "./RunTabs";

// What the execution's runs produced, one card per task in the order the tasks first ran: the agents, the task, its
// runs as tabs with their outcomes (the selected one's result is shown, the newest by default), and what they wrote as
// markdown, every result with its versions (the same blocks as the task page; the run tabs replace the version picker when
// every version is a run's). A task whose runs wrote nothing shows why: its error, the names of its outputs, or that it
// is still running. Below them, Coordination: the workers, the tasks' checklists and decisions, and the agent sessions of every run
// (ExecutionCoordination).
export async function ExecutionResults({ executionId, definition, runs, chosen, agentColors }: { executionId: string; definition: FlowDefinition; runs: RunView[]; chosen: string | undefined; agentColors: readonly AgentColorSource[] }) {
  const [tasks, coordination, records] = await Promise.all([loadExecutionResults(runs), loadExecutionCoordination(getDb(), getUsageStore(), runs), readExecutionCoordinationRecords(getDb(), executionId)]);
  const workers = await loadExecutionWorkers(getDb(), executionId, definition, coordination);

  return <ExecutionResultsContent executionId={executionId} tasks={tasks} workers={workers} records={records} coordination={coordination} chosen={chosen} agentColors={agentColors} loadRunEvents={loadRunEvents} />;
}

// What ExecutionResults draws once its tasks, workers, records and coordination are loaded: Results, then Coordination.
export function ExecutionResultsContent({ executionId, tasks, workers, records, coordination, chosen, agentColors, loadRunEvents }: { executionId: string; tasks: TaskResults[]; workers: CoordinationWorker[]; records: TaskCoordinationRecord[]; coordination: ExecutionCoordinationGroup[]; chosen: string | undefined; agentColors: readonly AgentColorSource[]; loadRunEvents?: RunEventsLoader }) {
  return (
    <>
      <section className="exec-section">
        <h2>Results</h2>
        {tasks.length === 0 ? <p className="faint">No run yet.</p> : tasks.map((task) => <TaskResultsCard key={task.taskId} task={task} executionId={executionId} chosen={chosen} agentColors={agentColors} />)}
      </section>
      <ExecutionCoordination executionId={executionId} workers={workers} records={records} groups={coordination} agentColors={agentColors} loadRunEvents={loadRunEvents} />
    </>
  );
}

function TaskResultsCard({ task, executionId, chosen, agentColors }: { task: TaskResults; executionId: string; chosen: string | undefined; agentColors: readonly AgentColorSource[] }) {
  const first = task.runs[0];
  const executionHref = `/executions/${encodeURIComponent(executionId)}`;
  const hrefOf = (version: ResultVersion) => `${executionHref}?v=${encodeURIComponent(versionKey(version))}`;
  const hrefOfRun = (run: RunView) => {
    const version = versionOfRun(task.sets, run.runId);

    return version ? hrefOf(version) : executionHref;
  };

  return (
    <article id={resultAnchor(task.taskId)} className="card run-result" style={{ "--agent-color": agentColorOf(agentColors, first.agent) } as CSSProperties}>
      <header className="run-result-head">
        <code>{[...new Set(task.runs.map((run) => agentLabelOf(agentColors, run.agent)))].join(", ")}</code>
        <Link href={first.taskUrl}>{first.taskTitle}</Link>
        <Estimate runs={task.runs} />
        <span className="muted"><LocalTime date={first.startedAt} />, {formatDuration(task.runs.reduce((sum, run) => sum + run.seconds, 0) * 1000)}</span>
        <RunTabs runs={task.runs} selected={selectedRun(task.runs, task.sets, chosen)} hrefOf={hrefOfRun} />
      </header>
      {task.sets.length === 0 ? <NoResult runs={task.runs} /> : task.sets.map((set) => (
        <div key={set.key} className="run-result-set">
          <h3>{set.title}</h3>
          <ResultBlock set={set} chosen={chosen} hrefOf={hrefOf} hrefs={taskHrefs} loadResult={loadResult} withQuestion={false} hidePicker={areAllRunVersions(task.runs, task.sets)} agents={agentColors} />
        </div>
      ))}
    </article>
  );
}

function Estimate({ runs }: { runs: RunView[] }) {
  const estimate = runs.findLast((run) => run.estimate)?.estimate;

  return estimate ? <span className="muted">{estimateText(estimate)}</span> : null;
}

// The newest run's account of why there is nothing to read yet.
function NoResult({ runs }: { runs: RunView[] }) {
  const last = runs[runs.length - 1];
  const shown = shownResultOf(last);

  if (shown.kind === "error") {
    return <div className="problems">{shown.text}</div>;
  }

  if (shown.kind === "outputs") {
    return <div className="muted">Output: {shown.text}</div>;
  }

  return <div className="faint">{last.outcome === "running" ? "Running…" : "No result written."}</div>;
}
