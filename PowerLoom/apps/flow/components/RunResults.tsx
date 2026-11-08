import Link from "next/link";
import { LocalTime } from "@powerloom/ui";
import { formatDuration } from "@/lib/format";
import { estimateText, shownResultOf } from "@/lib/runResult";
import { runTone } from "@/lib/stepLooks";
import type { RunView } from "@/lib/views";
import { StatusBadge } from "./StatusBadge";

// What every run of the execution produced, in the order the runs happened: the agent, the run's outcome and the result
// it wrote, else its result items, its error or the names of its outputs.
export function RunResults({ runs }: { runs: RunView[] }) {
  return (
    <section className="exec-section">
      <h2>Results</h2>
      {runs.length === 0 ? <p className="faint">No run yet.</p> : runs.map((run) => <RunResult key={run.runId} run={run} />)}
    </section>
  );
}

function RunResult({ run }: { run: RunView }) {
  return (
    <article className="card run-result">
      <header className="run-result-head">
        <code>{run.agent}</code>
        <StatusBadge tone={runTone(run.outcome)} label={run.outcome} />
        {run.resultStatus && run.resultStatus !== "complete" && <span className="muted">{run.resultStatus}</span>}
        <a href={run.taskUrl} target="_blank" rel="noreferrer">{run.taskTitle} ↗</a>
        {run.estimate && <span className="muted">{estimateText(run.estimate)}</span>}
        <span className="muted"><LocalTime date={run.startedAt} />, {formatDuration(run.seconds)}</span>
        <Link href={run.runUrl} className="end">RUN-{run.runId}</Link>
      </header>
      <RunBody run={run} />
    </article>
  );
}

function RunBody({ run }: { run: RunView }) {
  const shown = shownResultOf(run);

  if (shown.kind === "result") {
    return <div className="run-result-body">{shown.text}</div>;
  }

  if (shown.kind === "error") {
    return <div className="problems">{shown.text}</div>;
  }

  if (shown.kind === "outputs") {
    return <div className="muted">Output: {shown.text}</div>;
  }

  return <div className="faint">{run.outcome === "running" ? "Running…" : "No result written."}</div>;
}
