import Link from "next/link";
import { Breadcrumbs, LocalTime, RunningStrip } from "@powerloom/ui";
import type { ExecutionView as View, RunView } from "@/lib/views";
import { actionsOffered } from "@/lib/executionRerun";
import { runningRunsOf } from "@/lib/executionRuns";
import { executionStatusBadge } from "@/lib/executionStatus";
import { loopAgentOf, loopFactsOf } from "@/lib/loopFacts";
import { stepName } from "@/lib/stations";
import type { ExecutionActions } from "@/models/ExecutionActions";
import type { ExecutionBadge } from "@/models/ExecutionBadge";
import { LoopFacts } from "./LoopFacts";
import { StartedBy } from "./StartedBy";
import { StartedOverAs } from "./StartedOverAs";
import { StatusBadge } from "./StatusBadge";
import { TargetLink } from "./TargetLink";

const CRUMBS_BEFORE_EXECUTION = [{ label: "Executions", href: "/executions" }];

// The header of an execution, laid out like a task's: where it sits, its id and status, the flow it runs and for what, its
// version and times (live while it runs), Cancel while it runs, and Re-run and Start over where actionsOffered allows them (each
// asks first: useExecutionActions). `busy` is any action under way; `isCancelling` only a cancel. A running strip per run in
// progress, as a task's header shows it; `labels` name the agents.
export function ExecutionHeader({ execution, labels, busy, isCancelling, onCancel, actions }: { execution: View; labels: ReadonlyMap<string, string>; busy: boolean; isCancelling: boolean; onCancel: () => void; actions: ExecutionActions }) {
  const running = execution.status === "running";
  const offered = actionsOffered(execution);
  const badge = executionStatusBadge(execution);

  return (
    <>
      <Breadcrumbs crumbs={[...CRUMBS_BEFORE_EXECUTION, { label: execution.id }]} />
      <section className="pbi-hero">
        <div className="hero-top">
          <div className="hero-title">
            <div className="hero-id"><span className="id">{execution.id}</span><ExecutionPill badge={badge} /></div>
            <h1 className="item-title-head"><Link href={`/?flow=${encodeURIComponent(execution.flowId)}`}>{execution.flowName}</Link> → <TargetLink target={execution.target} /></h1>
            <ExecutionFacts execution={execution} labels={labels} />
          </div>
          <div className="hero-actions">
            {offered.rerun && <button type="button" className="secondary" onClick={actions.rerun} disabled={busy}>Re-run</button>}
            {offered.startOver && <button type="button" className="secondary" onClick={actions.startOver} disabled={busy}>Start over</button>}
            {running && <button type="button" className="danger" onClick={onCancel} disabled={busy}>{isCancelling ? "Cancelling…" : "Cancel execution"}</button>}
          </div>
        </div>
        {runningRunsOf(execution.runs).map((run) => <RunStrip key={run.runId} run={run} labels={labels} />)}
      </section>
    </>
  );
}

// The pill links to the person's task when the execution waits on one.
function ExecutionPill({ badge }: { badge: ExecutionBadge }) {
  const pill = <StatusBadge tone={badge.tone} label={badge.label} title={badge.title} />;

  return badge.href ? <Link href={badge.href}>{pill}</Link> : pill;
}

function RunStrip({ run, labels }: { run: RunView; labels: ReadonlyMap<string, string> }) {
  return <RunningStrip run={{ id: run.runId, itemId: run.taskId, startedAt: new Date(run.startedAt) }} agentLabel={stepName(labels, run.agent)} itemHref={run.taskUrl} runHref={run.runUrl} />;
}

function ExecutionFacts({ execution, labels }: { execution: View; labels: ReadonlyMap<string, string> }) {
  return (
    <p className="exec-facts">
      <span>v{execution.flowVersion}</span>
      <StartedBy view={execution} />
      <StartedOverAs view={execution} />
      <LoopFacts facts={loopFactsOf(execution.loops, loopAgentOf(execution.definition, labels))} />
      <span>started <LocalTime date={execution.startedAt} /></span>
      {execution.finishedAt && <span>finished <LocalTime date={execution.finishedAt} /></span>}
      {execution.status === "running" && <span className="exec-live">live</span>}
    </p>
  );
}
