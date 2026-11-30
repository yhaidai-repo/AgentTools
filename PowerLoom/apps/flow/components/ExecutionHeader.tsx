import Link from "next/link";
import { Dropdown, RunningStrip, StationLine, TimeAgo, WorkEffortStats, WorkFact, WorkHeader, WorkStat, executionWorkStatus } from "@powerloom/ui";
import type { ExecutionView as View, RunView } from "@/lib/views";
import { actionsOffered } from "@/lib/executionRerun";
import { runCountsOf, runningRunsOf } from "@/lib/executionRuns";
import { executionStatusBadge } from "@/lib/executionStatus";
import { loopAgentOf, loopFactsOf } from "@/lib/loopFacts";
import { stationsOf, stepName } from "@/lib/stations";
import { taskUrl } from "@/lib/webUrl";
import type { ActionsOffered } from "@/models/ActionsOffered";
import type { ExecutionActions } from "@/models/ExecutionActions";
import type { FlowAgent } from "@/models/FlowAgent";
import { LinkedExecutions } from "./LinkedExecutions";
import { LoopFacts } from "./LoopFacts";
import { StartedOverAs } from "./StartedOverAs";
import { TargetLink } from "./TargetLink";

const CRUMBS_BEFORE_EXECUTION = [{ label: "Executions", href: "/executions" }];

interface ExecutionHeaderProps {
  execution: View;
  labels: ReadonlyMap<string, string>;
  agents: readonly FlowAgent[];
  /** Any action is under way. */
  busy: boolean;
  /** The action under way is a cancel. */
  isCancelling: boolean;
  onCancel: () => void;
  actions: ExecutionActions;
}

interface ExecutionMenuItemsProps {
  busy: boolean;
  onStartOver: () => void;
}

// The header of an execution on the shared work header. Re-run, Start over and Cancel show where actionsOffered allows
// them, and each asks first (useExecutionActions and the page's cancel). While it runs the button is Cancel; Start over waits in the menu.
export function ExecutionHeader({ execution, labels, agents, busy, isCancelling, onCancel, actions }: ExecutionHeaderProps) {
  const offered = actionsOffered(execution);
  const waitingTaskId = waitingTaskOf(execution);
  const hasActions = waitingTaskId !== null || offered.rerun || offered.startOver || offered.cancel;

  return (
    <WorkHeader
      crumbs={[...CRUMBS_BEFORE_EXECUTION, { label: execution.id }]}
      id={execution.id}
      kind={<span className="kind-tag kind-flow">Execution</span>}
      status={executionWorkStatus(executionStatusBadge(execution))}
      title={`${execution.flowName} → ${execution.target.label}`}
      actions={hasActions && <HeaderActions waitingForItemId={waitingTaskId} offered={offered} busy={busy} isCancelling={isCancelling} onCancel={onCancel} actions={actions} />}
      facts={{ context: <ContextFacts execution={execution} />, own: <OwnFacts execution={execution} labels={labels} />, time: <TimeFacts execution={execution} /> }}
      stats={<ExecutionStats execution={execution} />}
      live={runningRunsOf(execution.runs).map((run) => <RunStrip key={run.runId} run={run} labels={labels} />)}
      track={<ExecutionTrack execution={execution} agents={agents} />}
    />
  );
}

type HeaderActionsProps = Pick<ExecutionHeaderProps, "busy" | "isCancelling" | "onCancel" | "actions"> & { offered: ActionsOffered; waitingForItemId: string | null };

// The person's task comes first, as the filled button; what the ⋯ menu holds can't be pressed by mistake.
function HeaderActions({ waitingForItemId, offered, busy, isCancelling, onCancel, actions }: HeaderActionsProps) {
  // Start over is always in the menu: the button is Re-run, or Cancel while the execution runs.
  const hasMenu = offered.startOver && (offered.rerun || offered.cancel);

  return (
    <>
      {waitingForItemId !== null && <Link className="button" href={taskUrl(waitingForItemId)}>Open the task waiting on you</Link>}
      <MainActionButton offered={offered} busy={busy} isCancelling={isCancelling} onCancel={onCancel} actions={actions} />
      {hasMenu && (
        <Dropdown label="More actions" align="right" pill trigger={<span aria-hidden="true">⋯</span>}>
          <ExecutionMenuItems busy={busy} onStartOver={actions.startOver} />
        </Dropdown>
      )}
    </>
  );
}

// While the execution runs its one button is Cancel (it asks first); once it has ended, Re-run.
function MainActionButton({ offered, busy, isCancelling, onCancel, actions }: Pick<HeaderActionsProps, "offered" | "busy" | "isCancelling" | "onCancel" | "actions">) {
  if (offered.cancel) {
    return <button type="button" className="danger" onClick={onCancel} disabled={busy}>{isCancelling ? "Cancelling…" : "Cancel execution"}</button>;
  }

  return offered.rerun ? <button type="button" className="secondary" onClick={actions.rerun} disabled={busy}>Re-run</button> : null;
}

/** What the ⋯ menu holds: Start over, never the filled button. */
export function ExecutionMenuItems({ busy, onStartOver }: ExecutionMenuItemsProps) {
  return <button type="button" className="menu-item" role="menuitem" onClick={onStartOver} disabled={busy}>Start over</button>;
}

function ContextFacts({ execution }: { execution: View }) {
  return (
    <>
      <WorkFact label="Target"><TargetLink target={execution.target} /></WorkFact>
      <WorkFact label="Started by"><LinkedExecutions text={execution.startedBy ?? "Manual"} /></WorkFact>
      <StartedOverAs view={execution} />
    </>
  );
}

function OwnFacts({ execution, labels }: { execution: View; labels: ReadonlyMap<string, string> }) {
  return (
    <>
      <WorkFact label="Flow"><Link href={`/?flow=${encodeURIComponent(execution.flowId)}`}>{execution.flowName}</Link> <span className="mono">v{execution.flowVersion}</span></WorkFact>
      <LoopFacts facts={loopFactsOf(execution.loops, loopAgentOf(execution.definition, labels))} />
    </>
  );
}

function TimeFacts({ execution }: { execution: View }) {
  return (
    <>
      <WorkFact label="Started"><span className="mono"><TimeAgo date={execution.startedAt} /></span></WorkFact>
      {execution.finishedAt && <WorkFact label="Finished"><span className="mono"><TimeAgo date={execution.finishedAt} /></span></WorkFact>}
      {execution.status === "running" && <span className="live">live</span>}
    </>
  );
}

// Core keeps the first open human task even after the execution ended; only a running execution waits on it.
function waitingTaskOf(execution: View): string | null {
  return execution.status === "running" ? execution.attention.waitingForItemId : null;
}

function ExecutionStats({ execution }: { execution: View }) {
  const { done, total } = execution.progress;
  const { failed, cancelled } = runCountsOf(execution.runs);

  return (
    <>
      {waitingTaskOf(execution) !== null && <WaitingStat title={execution.waitingTitle ?? undefined} />}
      <WorkStat label="Steps" value={`${done} of ${total}`} />
      {/* A run in progress has no usage record yet, so the usage totals would leave it out of Runs. */}
      <WorkEffortStats totals={{ ...execution.usage, runs: execution.runs.length }} failed={failed} cancelled={cancelled} />
    </>
  );
}

// The note is cut short in its tile, so the hint carries the whole title.
function WaitingStat({ title }: { title: string | undefined }) {
  return <WorkStat label="Waiting on you" value="1 task" note={title} hint={title} tone="warn" />;
}

function RunStrip({ run, labels }: { run: RunView; labels: ReadonlyMap<string, string> }) {
  return <RunningStrip run={{ id: run.runId, itemId: run.taskId, startedAt: new Date(run.startedAt) }} agentLabel={stepName(labels, run.agent)} itemHref={run.taskUrl} runHref={run.runUrl} />;
}

// An execution without steps has no line to draw.
function ExecutionTrack({ execution, agents }: { execution: View; agents: readonly FlowAgent[] }) {
  const stations = stationsOf(execution, agents);

  if (stations.length === 0) {
    return null;
  }

  return <StationLine stations={stations} running={runningRunsOf(execution.runs).length > 0} />;
}
