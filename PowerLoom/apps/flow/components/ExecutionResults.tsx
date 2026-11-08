import { ResultBlock, formatDuration, LocalTime, outcomeDot } from "@powerloom/ui";
import type { ResultVersion } from "@powerloom/core";
import { versionKey } from "@powerloom/core";
import Link from "next/link";
import { loadExecutionResults, type TaskResults } from "@/lib/executionResults";
import { loadResult } from "@/lib/itemPage";
import { estimateText, shownResultOf } from "@/lib/runResult";
import { taskHrefs } from "@/lib/taskHrefs";
import type { RunView } from "@/lib/views";

// What the execution's runs produced, one card per task in the order the tasks first ran: the agents, the task, its
// runs with their outcomes, and what they wrote as markdown, every result with its versions behind a picker (the same
// blocks as the task page). A task whose runs wrote nothing shows why: its error, the names of its outputs, or that it
// is still running.
export async function ExecutionResults({ executionId, runs, chosen }: { executionId: string; runs: RunView[]; chosen: string | undefined }) {
  const tasks = await loadExecutionResults(runs);

  return (
    <section className="exec-section">
      <h2>Results</h2>
      {tasks.length === 0 ? <p className="faint">No run yet.</p> : tasks.map((task) => <TaskResultsCard key={task.taskId} task={task} executionId={executionId} chosen={chosen} />)}
    </section>
  );
}

function TaskResultsCard({ task, executionId, chosen }: { task: TaskResults; executionId: string; chosen: string | undefined }) {
  const first = task.runs[0];
  const hrefOf = (version: ResultVersion) => `/executions/${encodeURIComponent(executionId)}?v=${encodeURIComponent(versionKey(version))}`;

  return (
    <article className="card run-result">
      <header className="run-result-head">
        <code>{[...new Set(task.runs.map((run) => run.agent))].join(", ")}</code>
        <Link href={first.taskUrl}>{first.taskTitle}</Link>
        <Estimate runs={task.runs} />
        <span className="muted"><LocalTime date={first.startedAt} />, {formatDuration(task.runs.reduce((sum, run) => sum + run.seconds, 0) * 1000)}</span>
        <span className="end run-links">{task.runs.map((run) => <RunLink key={run.runId} run={run} />)}</span>
      </header>
      {task.sets.length === 0 ? <NoResult runs={task.runs} /> : task.sets.map((set) => (
        <div key={set.key} className="run-result-set">
          <h3>{set.title}</h3>
          <ResultBlock set={set} chosen={chosen} hrefOf={hrefOf} hrefs={taskHrefs} loadResult={loadResult} withQuestion={false} />
        </div>
      ))}
    </article>
  );
}

function RunLink({ run }: { run: RunView }) {
  return <Link href={run.runUrl} className="run-outcome" title={run.outcome}><span className={`dot ${outcomeDot(run.outcome)}`} />RUN-{run.runId}</Link>;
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
