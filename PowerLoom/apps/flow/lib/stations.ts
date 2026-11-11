import { formatDuration, type Station, type StationState } from "@powerloom/ui";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import type { FlowAgent } from "@/models/FlowAgent";
import { disabledAgentsOf } from "./disabledAgents";
import { isStepUnstarted, stepTone } from "./stepLooks";
import type { ExecutionView, RunView, StepView } from "./views";

/** One station per agent node, in the order the flow runs them; parallel nodes can be current together. */
export function stationsOf(execution: ExecutionView, agents: readonly FlowAgent[]): Station[] {
  const labels = new Map(agents.map((agent) => [agent.id, agent.label]));
  const disabled = new Set(disabledAgentsOf(execution.definition, agents));
  const steps = new Map(execution.steps.map((step) => [step.nodeId, step]));

  return topologicalOrder(execution.definition).flatMap((nodeId) => {
    const step = steps.get(nodeId);

    return step ? [stationOf(step, execution, stepName(labels, step.agent), disabled.has(step.agent))] : [];
  });
}

/** What a step is called wherever the page names one (a station, a window): its agent's label. */
export function stepName(labels: ReadonlyMap<string, string>, agentId: string): string {
  return labels.get(agentId) ?? agentId;
}

/** The station's state from its task's status; what an execution that is over left unfinished did not happen. */
export function stationState(status: string, executionStatus: ExecutionView["status"]): StationState {
  const tone = stepTone(status);

  if (tone === "done") {
    return "passed";
  }

  if (tone === "skipped") {
    return "skipped";
  }

  if (tone === "cancelled") {
    return executionStatus === "cancelled" ? "skipped" : "failed";
  }

  if (executionStatus !== "running") {
    return "skipped";
  }

  return tone === "pending" ? "ahead" : "current";
}

/** The agent nodes' ids, a node after the nodes that feed it; nodes no edge orders keep the definition's order. */
export function topologicalOrder(definition: FlowDefinition): string[] {
  const agentIds = definition.nodes.map((node) => node.id);
  const feeds = definition.edges.filter((edge) => agentIds.includes(edge.from) && agentIds.includes(edge.to));
  const ordered: string[] = [];
  const isFed = (id: string) => feeds.every((edge) => edge.to !== id || ordered.includes(edge.from));

  while (ordered.length < agentIds.length) {
    const waiting = agentIds.filter((id) => !ordered.includes(id));

    ordered.push(waiting.find(isFed) ?? waiting[0]);
  }

  return ordered;
}

function stationOf(step: StepView, execution: ExecutionView, name: string, isAgentDisabled: boolean): Station {
  const state = stationState(step.status, execution.status);
  const runs = execution.runs.filter((run) => run.nodeId === step.nodeId);

  return { key: step.nodeId, name, state, detail: detailOf(state, runs), note: noteOf(step, execution.status, isAgentDisabled) };
}

function noteOf(step: StepView, executionStatus: ExecutionView["status"], isAgentDisabled: boolean): string | null {
  if (executionStatus !== "running") {
    return null;
  }

  if (step.awaitsApproval) {
    return "waiting for approval";
  }

  if (isAgentDisabled && isStepUnstarted(step.status)) {
    return "agent disabled";
  }

  return stepTone(step.status) === "blocked" ? "blocked" : null;
}

function detailOf(state: StationState, runs: RunView[]): string {
  if (state === "skipped") {
    return "skipped";
  }

  if (runs.length === 0) {
    return "";
  }

  return `${formatDuration(runs.reduce((sum, run) => sum + run.seconds, 0) * 1000)} · ${runs.length === 1 ? "1 run" : `${runs.length} runs`}`;
}
