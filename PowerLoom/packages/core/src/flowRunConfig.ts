import { isLastRoundDecider, loopOfNode } from "./flowLoops";
import { approvalOf, callsOf, type FlowAgentNode, type FlowDefinition } from "./models/FlowDefinition";
import { flowKindOf } from "./models/FlowKind";
import type { RunConfig } from "./models/RunConfig";

// The run config a flow sets on a node's task (the backend's FlowRunConfig.Of): the node's calls, required then optional,
// and the kinds of its required predecessors (a node may always hand work back to a step before it), are what its run may
// create, replacing its agent's canAssign; the required calls are what it must hand off to itself. A node in a loop also
// records its round; in the last round the loop's decider loses the call back into the entry, so it can only hand on or stop
// (commitCreatedTasks refuses the hand-back too). That is a fixed flow; any other kind takes no order from its edges
// (permittedRunConfigOf).
export function flowRunConfigOf(definition: FlowDefinition, node: FlowAgentNode, round = 1): RunConfig {
  if (flowKindOf(definition) !== "fixed") {
    return permittedRunConfigOf(definition, node);
  }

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

// An orchestrated flow's edges are what its entry may call (permissionsOf): the entry may create the tasks of every node it reaches (its
// calls, all optional) and must hand off to none. A worker may create only what its own edges lead to (handOffsOf), and that is a hand-off
// the Coordinator approves before the next node starts; nothing is required, hands back or goes round a loop. A flow of an unknown kind grants nothing.
function permittedRunConfigOf(definition: FlowDefinition, node: FlowAgentNode): RunConfig {
  const createTasks = unique(callsOf(definition, node.id).map((call) => call.node.kind));

  return { approval: approvalOf(definition, node), createTasks, mustHandOff: [] };
}

function handedBackKinds(definition: FlowDefinition, node: FlowAgentNode): string[] {
  const predecessors = definition.edges.filter((edge) => edge.kind === "required" && edge.to === node.id).map((edge) => edge.from);

  return definition.nodes.filter((candidate) => predecessors.includes(candidate.id)).map((candidate) => candidate.kind);
}

function unique(kinds: string[]): string[] {
  return [...new Set(kinds)];
}
