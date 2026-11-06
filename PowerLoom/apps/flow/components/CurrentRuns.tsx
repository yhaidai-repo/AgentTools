import { formatDuration } from "@/lib/format";
import type { RunView } from "@/lib/views";

// The runs in progress right now (parallel nodes can have several): the agent, its task, how long it has run, the run's
// page in the web app.
export function CurrentRuns({ runs }: { runs: RunView[] }) {
  return (
    <section className="exec-section">
      <h2>Current run</h2>
      {runs.length === 0 ? <p className="faint">No run in progress.</p> : runs.map((run) => <CurrentRun key={run.runId} run={run} />)}
    </section>
  );
}

function CurrentRun({ run }: { run: RunView }) {
  return (
    <div className="card current-run">
      <code>{run.agent}</code>
      <a href={run.taskUrl} target="_blank" rel="noreferrer">{run.taskTitle} ↗</a>
      <span className="muted">running for {formatDuration(run.seconds)}</span>
      <a href={run.runUrl} target="_blank" rel="noreferrer" className="end">RUN-{run.runId} ↗</a>
    </div>
  );
}
