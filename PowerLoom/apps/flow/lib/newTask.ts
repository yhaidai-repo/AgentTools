import type { NewTaskChoice } from "@/models/NewTaskChoice";
import type { RunScope } from "@/models/RunScope";
import type { WorkspaceFlow } from "@/models/WorkspaceFlow";
import { firstAgentKind, firstAgentNode } from "./firstAgent";

type PickableFlow = Pick<WorkspaceFlow, "id" | "name" | "definition">;

/** New item's address for a task, for a flow, or for no flow when the id is empty. */
export function newTaskUrl(flowId: string): string {
  return flowId === "" ? "/tasks/new" : `/tasks/new?flow=${encodeURIComponent(flowId)}`;
}

/** New item's address for a PBI; the flow picked for a task is kept, so switching back finds it. */
export function newPbiUrl(flowId: string): string {
  return flowId === "" ? "/tasks/new?item=pbi" : `/tasks/new?item=pbi&flow=${encodeURIComponent(flowId)}`;
}

/** The flow a page narrowed to a flow stands for; empty under any other scope. */
export function scopedFlowId(scope: RunScope | null): string {
  return scope?.kind === "flow" ? scope.id : "";
}

/** The flows a task can be made for: those with an agent, whose type the task takes. */
export function flowsForNewTask(flows: readonly PickableFlow[]): PickableFlow[] {
  return flows.filter((flow) => firstAgentKind(flow.definition) !== null);
}

/** An empty flow id is no flow; an id the vault does not have, or a flow without agents, is missing. */
export function newTaskChoiceOf(flows: readonly PickableFlow[], flowId: string): NewTaskChoice {
  if (flowId === "") {
    return { kind: "none" };
  }

  const type = firstTypeOf(flows, flowId);

  return type === null ? { kind: "missing" } : { kind: "flow", flowId, type };
}

/** The agent a task for the chosen flow goes to, the flow's first node's; undefined without a flow. */
export function flowAgentOf(flows: readonly PickableFlow[], choice: NewTaskChoice): string | undefined {
  if (choice.kind !== "flow") {
    return undefined;
  }

  const flow = flows.find((candidate) => candidate.id === choice.flowId);

  return flow ? firstAgentNode(flow.definition)?.agent : undefined;
}

function firstTypeOf(flows: readonly PickableFlow[], flowId: string): string | null {
  const flow = flows.find((candidate) => candidate.id === flowId);

  return flow ? firstAgentKind(flow.definition) : null;
}
