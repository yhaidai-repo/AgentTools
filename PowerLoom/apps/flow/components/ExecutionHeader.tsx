import Link from "next/link";
import { Breadcrumbs, LocalTime } from "@powerloom/ui";
import type { ExecutionView as View } from "@/lib/views";
import { actionsOffered } from "@/lib/executionRerun";
import type { ExecutionActions } from "@/models/ExecutionActions";
import { StartedBy } from "./StartedBy";
import { StartedOverAs } from "./StartedOverAs";
import { StatusBadge } from "./StatusBadge";
import { TargetLink } from "./TargetLink";

const CRUMBS_BEFORE_EXECUTION = [{ label: "Executions", href: "/executions" }];

// The header of an execution, laid out like a task's: where it sits, its id and status, the flow it runs and for what, its
// version and times (live while it runs), Cancel while it runs, and Re-run and Start over where actionsOffered allows them (each
// asks first: useExecutionActions). `busy` is any action under way; `isCancelling` only a cancel.
export function ExecutionHeader({ execution, busy, isCancelling, onCancel, actions }: { execution: View; busy: boolean; isCancelling: boolean; onCancel: () => void; actions: ExecutionActions }) {
  const running = execution.status === "running";
  const offered = actionsOffered(execution);

  return (
    <>
      <Breadcrumbs crumbs={[...CRUMBS_BEFORE_EXECUTION, { label: execution.id }]} />
      <section className="pbi-hero">
        <div className="hero-top">
          <div className="hero-title">
            <div className="hero-id"><span className="id">{execution.id}</span><StatusBadge tone={execution.status} /></div>
            <h1 className="item-title-head"><Link href={`/?flow=${encodeURIComponent(execution.flowId)}`}>{execution.flowName}</Link> → <TargetLink target={execution.target} /></h1>
            <ExecutionFacts execution={execution} />
          </div>
          <div className="hero-actions">
            {offered.rerun && <button type="button" className="secondary" onClick={actions.rerun} disabled={busy}>Re-run</button>}
            {offered.startOver && <button type="button" className="secondary" onClick={actions.startOver} disabled={busy}>Start over</button>}
            {running && <button type="button" className="danger" onClick={onCancel} disabled={busy}>{isCancelling ? "Cancelling…" : "Cancel"}</button>}
          </div>
        </div>
      </section>
    </>
  );
}

function ExecutionFacts({ execution }: { execution: View }) {
  return (
    <p className="exec-facts">
      <span>v{execution.flowVersion}</span>
      <StartedBy view={execution} />
      <StartedOverAs view={execution} />
      <span>started <LocalTime date={execution.startedAt} /></span>
      {execution.finishedAt && <span>finished <LocalTime date={execution.finishedAt} /></span>}
      {execution.status === "running" && <span className="exec-live">live</span>}
    </p>
  );
}
