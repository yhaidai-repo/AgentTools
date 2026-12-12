import type { TaskLike } from "@powerloom/core/src/models/TaskLike";
import { flowMarkersOf } from "@powerloom/core/src/flowSteps";
import { kindTag, taskState } from "../lib/taskLooks";
import { HrefLink } from "./HrefLink";

// A task's kind as a tag: warm for human work, cool for agent work.
export function TaskKindTag({ kind, isFactProposal = false, isCoordinatorHandOff = false }: { kind: string; isFactProposal?: boolean; isCoordinatorHandOff?: boolean }) {
  const tag = kindTag(kind, isFactProposal, isCoordinatorHandOff);

  return <span className={`kind-tag ${tag.tone}`}>{tag.label}</span>;
}

// A task's state as a pill.
export function TaskStatePill({ task, isCoordinatorHandOff = false }: { task: TaskLike; isCoordinatorHandOff?: boolean }) {
  const state = taskState(task, isCoordinatorHandOff);

  return <span className={`task-pill ${state.tone}`}>{state.label}</span>;
}

// The active flow executions that have tasks on a PBI (user decision 2026-11-11): "In flow FX-n" linking to the execution in the Flow
// app, one chip each; `grouped` (the lists) folds several into "In 2 flows" with the ids on hover. Nothing for a PBI without any, and
// nothing when there is no Flow app to link to.
export function InFlowTags({ executionIds, executionHref, grouped = false }: { executionIds: string[]; executionHref: (executionId: string) => string; grouped?: boolean }) {
  if (executionIds.length === 0 || executionHref(executionIds[0]) === "") {
    return null;
  }

  if (grouped && executionIds.length > 1) {
    return <span className="kind-tag kind-flow" title={executionIds.join(", ")}>In {executionIds.length} flows</span>;
  }

  return <>{executionIds.map((id) => <HrefLink key={id} plain className="kind-tag kind-flow" href={executionHref(id)} title={`Flow execution ${id}`}>In flow {id}</HrefLink>)}</>;
}

// A task of a flow execution (flow_execution_id, PowerLoom Flow phase 2): a small tag linking to the execution in
// the Flow app; nothing for every other task.
export function FlowTag({ item, executionHref }: { item: { flowExecutionId: string | null; data: unknown }; executionHref: (executionId: string) => string }) {
  const markers = flowMarkersOf(item);

  const href = markers ? executionHref(markers.flowExecutionId) : "";

  if (!markers || href === "") {
    return null;
  }

  return <HrefLink plain className="kind-tag kind-flow" href={href} title={`Flow execution ${markers.flowExecutionId}, node ${markers.flowNodeId}: open it in PowerLoom Flow`}>flow {markers.flowExecutionId}</HrefLink>;
}
