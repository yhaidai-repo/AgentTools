import { isLastRoundDecider, loopOfNode } from "./flowLoops";
import { approvalOf, callsOf, type FlowAgentNode, type FlowDefinition } from "./models/FlowDefinition";
import type { RunConfig } from "./models/RunConfig";

// The run config a flow sets on a node's task (the backend's FlowRunConfig.Of): the node's calls, required then optional,
// and the kinds of its required predecessors (a node may always hand work back to a step before it), are what its run may
// create, replacing its agent's canAssign; the required calls are what it must hand off to itself. A node in a loop also
// records its round; in the last round the loop's decider loses the call back into the entry, so it can only hand on or stop
// (commitCreatedTasks refuses the hand-back too).
export function flowRunConfigOf(definition: FlowDefinition, node: FlowAgentNode, round = 1): RunConfig {
  const calls = callsOf(definition, node.id);
  const required = calls.filter((call) => call.required).map((call) => call.node.kind);
  const optional = calls.filter((call) => !call.required).map((call) => call.node.kind);
  const kinds = unique([...required, ...optional, ...handedBackKinds(definition, node)]);
  const loop = loopOfNode(definition, node.id);

  if (!loop) {
    return { approval: approvalOf(definition, node), createTasks: kinds, mustHandOff: unique(required) };
  }

  const entryKind = definition.nodes.find((candidate) => candidate.id === loop.entry)?.kind;
  const createTasks = isLastRoundDecider(loop, node.id, round) ? kinds.filter((kind) => kind !== entryKind) : kinds;

  return { approval: approvalOf(definition, node), createTasks, mustHandOff: unique(required), loop: { round, max: loop.max, decider: loop.decider === node.id } };
}

function handedBackKinds(definition: FlowDefinition, node: FlowAgentNode): string[] {
  const predecessors = definition.edges.filter((edge) => edge.kind === "required" && edge.to === node.id).map((edge) => edge.from);

  return definition.nodes.filter((candidate) => predecessors.includes(candidate.id)).map((candidate) => candidate.kind);
}

function unique(kinds: string[]): string[] {
  return [...new Set(kinds)];
}
