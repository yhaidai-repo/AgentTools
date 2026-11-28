// A deep import of the pure word list: this module also runs in the apps' client code, which must not pull in the db package's driver.
import { FLOW_TRIGGERS } from "@powerloom/db/src/models/FlowTrigger";
import { z } from "zod";
import { flowLoopsOf, MOST_LOOP_ROUNDS } from "../flowLoops";
import { entryNodeOf, permissionsOf } from "../flowPermissions";
import { APPROVAL_MODES, type ApprovalMode } from "./ApprovalMode";
import { FLOW_KINDS, flowKindOf, type FlowKind } from "./FlowKind";
import { FLOW_WORKER_MODES } from "./FlowWorkerMode";

// A flow's canvas (PowerLoom Flow, design 2026-11-03): the one definition of what `flow.definition` holds, mirrored by
// the backend's FlowDefinitionRules (which also checks, against agent_config, that each node's kind is one its agent
// handles). Every node is an agent with the task kind it handles and the title its task gets; a flow has no trigger
// node (an execution starts from a task, a schedule or another agent's task_create), so the nodes nothing leads into
// start with the execution. A required edge makes the target wait for the source; an optional edge says the
// source's agent may create the target (today's canAssign). Positions are the canvas's.
// That is a fixed flow (`kind` fixed or left out, FlowKind). An orchestrated flow starts with its one entry node only (`entry`, the
// Coordinator): its edges are what that node may call, each with its limits (`maxCalls`, `mode`; left out, 5 calls and a live
// session), as the backend's FlowGraph reads them. Whether a person approves the calls is the flow's mode alone (flowApprovalOf); an
// `approval` an edge was saved with is dropped on reading.

export const FLOW_EDGE_KINDS = ["required", "optional"] as const;

export type FlowEdgeKind = typeof FLOW_EDGE_KINDS[number];

// The API keeps an edge's maxCalls in an int32 (FlowEdgeInput.MaxCalls): the most a call limit can say on the wire, not a ceiling on
// delegation (the session limits still apply at run time).
const MOST_EDGE_CALLS = 2_147_483_647;

const positionSchema = z.object({ x: z.number(), y: z.number() });

const nodeId = z.string().trim().min(1).describe("The node's id, unique in the flow");

export const agentNodeSchema = z.object({
  id: nodeId,
  type: z.literal("agent"),
  agent: z.string().trim().min(1).describe("The agent that runs the node's task (agent_list)"),
  kind: z.string().trim().min(1).describe("The task kind, one the agent handles"),
  title: z.string().trim().min(1).describe("The task's title; {kind} and {flow} are filled in"),
  runs: z.number().int().min(1).optional().describe("How many runs the node is expected to take (1 when left out)"),
  approval: z.enum(APPROVAL_MODES).optional().describe("Not used: kept for flows saved with it. Approval is the flow's own setting (flow_save)"),
  position: positionSchema,
  entry: z.boolean().optional().describe("Orchestrated flows only: true marks the entry node, the Coordinator the execution starts with; exactly one node is the entry and no edge leads into it. A fixed flow ignores it"),
});

export const flowNodeSchema = agentNodeSchema;

export const flowEdgeSchema = z.object({
  id: z.string().trim().min(1).describe("The edge's id, unique in the flow"),
  from: nodeId,
  to: nodeId,
  kind: z.enum(FLOW_EDGE_KINDS).describe("required: the source's agent must hand off to the target node; optional: the source's agent may create that task. In an orchestrated flow the edges are only what the entry node may call, whichever word they carry"),
  maxCalls: z.number().int().min(1).max(MOST_EDGE_CALLS).optional().describe("Orchestrated flows only: how many calls the entry node may make to this worker; 5 when left out. Live: messages in one Coordinator run, its start and follow-ups included. Task: tasks in one flow execution, over all the Coordinator's runs"),
  mode: z.enum(FLOW_WORKER_MODES).optional().describe("Orchestrated flows only: live (the entry node talks to the worker in a live agent session, the default when left out) or task (the worker runs a task while the entry node coordinates)"),
});

// A loop is a cycle of calls (flowLoopsOf); a save finds them all, so a caller sets only the closing call's `max` (3 when left out).
export const flowLoopSchema = z.object({
  closingEdge: z.string().trim().min(1).describe("The id of the optional call that goes back into the loop's first node"),
  max: z.number().int().min(1).max(MOST_LOOP_ROUNDS).optional().describe("The maximum rounds: passes through the loop in total, so 3 means the loop runs at most 3 times (2 hand-backs). 3 when left out; in the last round the agent that closes the loop can only hand on to the step after it, or stop"),
  nodes: z.array(nodeId).optional().describe("Filled in by the save: the loop's nodes from its first round the circle"),
  entry: nodeId.optional().describe("Filled in by the save: the loop's first node"),
});

export type FlowAgentNode = z.infer<typeof agentNodeSchema>;
export type FlowLoopSetting = z.infer<typeof flowLoopSchema>;
export type FlowNode = FlowAgentNode;
export type FlowEdge = z.infer<typeof flowEdgeSchema>;

export interface FlowDefinition {
  nodes: FlowNode[];
  edges: FlowEdge[];
  /** Whether a person approves before the next step: `ask` (the default when left out) or `auto`; a node may override it. */
  approval?: ApprovalMode;
  /** The loops (closed circles of calls) with their maximum rounds; a save writes the ones it finds (flowLoopsOf). */
  loops?: FlowLoopSetting[];
  /** `fixed` (when left out, as in every flow saved before kinds) or `orchestrated` (FlowKind); read it with flowKindOf. */
  kind?: FlowKind;
}

// The structural rules, as the backend checks them (FlowDefinitionRules.Check); one message per problem. `trigger`: the sync event
// the flow is started by (FLOW_TRIGGERS), null for none; a triggered flow needs a start node to hand the event to.
export function flowDefinitionProblems(definition: FlowDefinition, trigger: string | null = null): string[] {
  const problems: string[] = [];
  const nodeIds = new Set<string>();

  for (const node of definition.nodes) {
    if (nodeIds.has(node.id)) problems.push(`Node id "${node.id}" is used twice.`);
    nodeIds.add(node.id);
  }

  if (definition.nodes.length === 0) problems.push("A flow needs at least one agent node.");

  const edgeIds = new Set<string>();

  for (const edge of definition.edges) {
    if (edgeIds.has(edge.id)) problems.push(`Edge id "${edge.id}" is used twice.`);
    edgeIds.add(edge.id);
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) problems.push(`Edge "${edge.id}" goes from "${edge.from}" to "${edge.to}", but there is no such node.`);
    else if (edge.from === edge.to) problems.push(`Edge "${edge.id}" connects "${edge.from}" to itself.`);
  }

  problems.push(...kindProblems(nodeIds, definition));

  const triggerProblem = triggerProblemOf(definition, trigger);

  if (triggerProblem) problems.push(triggerProblem);

  return problems;
}

export const flowDefinitionSchema: z.ZodType<FlowDefinition> = z.object({
  nodes: z.array(flowNodeSchema).describe("The agent nodes"),
  edges: z.array(flowEdgeSchema).describe("What follows what; in an orchestrated flow, the workers the entry node may call"),
  approval: z.enum(APPROVAL_MODES).optional().describe("Not used: kept for flows saved with it. Approval is the flow's own setting (flow_save)"),
  loops: z.array(flowLoopSchema).optional().describe("The maximum rounds of each loop, as passes in total (a closed circle of calls, which needs an optional call back to its first node); a save finds the loops itself and keeps the `max` given here"),
  kind: z.enum(FLOW_KINDS).optional().describe("fixed (the default when left out): the edges are the order of the nodes and the nodes nothing leads into start the execution. orchestrated: only the entry node (the Coordinator) starts, and its edges are the workers it may call, each with its limits; an orchestrated flow has no loops"),
}).superRefine((definition, context) => {
  for (const message of flowDefinitionProblems(definition)) {
    context.addIssue({ code: "custom", message });
  }
});

// The edges of a fixed flow (one without a kind included) are the order of its nodes, so the order rules apply; the edges of an
// orchestrated flow are what its entry node may call, so only the entry rules do. Any other kind is refused, never read as fixed (the
// backend's FlowDefinitionRules.KindProblem).
function kindProblems(nodeIds: Set<string>, definition: FlowDefinition): string[] {
  const kind = flowKindOf(definition);

  switch (kind) {
    case "fixed": return orderProblems(nodeIds, definition);
    case "orchestrated": return entryProblems(definition);
    default: return [`Kind "${kind}" isn't "fixed" or "orchestrated".`];
  }
}

// A fixed flow's order rules: no cycle of required edges, sound loops, and no required edge out of a node only optional edges lead into.
function orderProblems(nodeIds: Set<string>, definition: FlowDefinition): string[] {
  const problems: string[] = [];
  const cycle = requiredCycle(definition);

  if (cycle) {
    problems.push(`Required edges form a cycle through "${cycle}".`);
  } else if (structureIsSound(nodeIds, definition)) {
    problems.push(...loopProblems(definition));
  }

  const waiting = requiredEdgeOutOfOptionalOnlyNode(definition);

  if (waiting) problems.push(`Edge "${waiting.id}": "${waiting.to}" can't wait for "${waiting.from}", which only optional edges lead into (its task may never be created).`);

  return problems;
}

// An orchestrated flow starts with its one entry node (the Coordinator) and nothing calls it; any other node, connected or not, is a
// worker it may call through an edge. The backend's FlowDefinitionRules.EntryProblem, word for word.
function entryProblems(definition: FlowDefinition): string[] {
  const entries = markedEntriesOf(definition).map((node) => node.id);

  if (entries.length === 0) {
    return ["An orchestrated flow needs an entry node (its Coordinator): mark one node as the entry."];
  }

  if (entries.length > 1) {
    return [`An orchestrated flow has exactly one entry node, but ${entries.length} are marked: ${entries.map((id) => `"${id}"`).join(", ")}.`];
  }

  const into = definition.edges.find((edge) => edge.to === entries[0]);

  return into ? [`Edge "${into.id}" leads into the entry node "${entries[0]}"; nothing calls the entry of an orchestrated flow.`] : [];
}

// The nodes marked as the entry: only `true` marks one.
function markedEntriesOf(definition: FlowDefinition): FlowAgentNode[] {
  return definition.nodes.filter((node) => node.entry === true);
}

// Loops are looked for once the nodes and edges are sound, as the backend does (it checks them in order).
function structureIsSound(nodeIds: Set<string>, definition: FlowDefinition): boolean {
  return nodeIds.size === definition.nodes.length && definition.nodes.length > 0 && definition.edges.every((edge) => nodeIds.has(edge.from) && nodeIds.has(edge.to) && edge.from !== edge.to);
}

function loopProblems(definition: FlowDefinition): string[] {
  const { problem } = flowLoopsOf(definition);

  return problem ? [problem] : [];
}

function triggerProblemOf(definition: FlowDefinition, trigger: string | null): string | null {
  if (trigger === null) return null;
  if (!(FLOW_TRIGGERS as readonly string[]).includes(trigger)) return `Trigger "${trigger}" isn't one of: ${FLOW_TRIGGERS.join(", ")}.`;

  return startNodesOf(definition).length === 0 ? `A flow started by "${trigger}" needs a start node (an agent node no required edge leads into), or the event would have no task to start with.` : null;
}

// A required cycle would wait for itself forever; the node the walk came back to, or null.
function requiredCycle(definition: FlowDefinition): string | null {
  const next = new Map<string, string[]>();

  for (const edge of definition.edges) {
    // A self-edge is reported on its own.
    if (edge.kind !== "required" || edge.from === edge.to) continue;
    next.set(edge.from, [...(next.get(edge.from) ?? []), edge.to]);
  }

  const finished = new Set<string>();
  const path = new Set<string>();

  const walk = (node: string): string | null => {
    if (finished.has(node)) return null;
    if (path.has(node)) return node;
    path.add(node);

    for (const target of next.get(node) ?? []) {
      const found = walk(target);

      if (found) return found;
    }

    path.delete(node);
    finished.add(node);

    return null;
  };

  for (const node of definition.nodes) {
    const found = walk(node.id);

    if (found) return found;
  }

  return null;
}

// The engine never creates the task of a node that only optional edges lead into (no required edge),
// so a required edge out of it would wait for a task that may never exist; the first such edge, or null.
function requiredEdgeOutOfOptionalOnlyNode(definition: FlowDefinition): FlowEdge | null {
  return definition.edges.find((edge) => edge.kind === "required" && isOptionalOnly(definition, edge.from)) ?? null;
}

/**
 * Fed by agent nodes through optional edges only: the engine never creates its task. An optional edge from a node
 * downstream of its target (any edges, any depth) is a back-edge, a hand-back loop; it feeds nothing, so it doesn't count
 * (the backend's FlowGraph.IsOptionalOnly).
 */
export function isOptionalOnly(definition: FlowDefinition, nodeId: string): boolean {
  const ids = new Set(definition.nodes.map((node) => node.id));
  const incoming = definition.edges.filter((edge) => edge.to === nodeId && ids.has(edge.from));

  if (incoming.some((edge) => edge.kind === "required")) return false;

  const downstream = downstreamOf(definition, nodeId);

  return incoming.some((edge) => !downstream.has(edge.from));
}

// The nodes an edge path of any kind leads to from `nodeId`.
function downstreamOf(definition: FlowDefinition, nodeId: string): Set<string> {
  const reached = new Set<string>();
  const pending = [nodeId];

  while (pending.length > 0) {
    const current = pending.pop() as string;

    for (const edge of definition.edges) {
      if (edge.from === current && !reached.has(edge.to)) {
        reached.add(edge.to);
        pending.push(edge.to);
      }
    }
  }

  return reached;
}

/** The approval mode a node's run uses: its own, else the flow's. */
export function approvalOf(definition: FlowDefinition, node: FlowAgentNode): ApprovalMode {
  return node.approval ?? flowApprovalOf(definition);
}

/** The flow's mode, `ask` when left out; it alone decides whether an orchestrated flow's calls to its workers need a person's approval. */
export function flowApprovalOf(definition: FlowDefinition): ApprovalMode {
  return definition.approval ?? "ask";
}

/**
 * The nodes the engine creates with the execution (the backend's FlowGraph.StartNodes). Fixed (no kind included): no required predecessor
 * and not optional-only. Orchestrated: the one entry node. Any other kind: none.
 */
export function startNodesOf(definition: FlowDefinition): FlowAgentNode[] {
  if (flowKindOf(definition) !== "fixed") {
    const entry = entryNodeOf(definition);

    return entry === null ? [] : [entry];
  }

  const required = new Set(definition.edges.filter((edge) => edge.kind === "required").map((edge) => edge.to));

  return definition.nodes.filter((node) => !required.has(node.id) && !isOptionalOnly(definition, node.id));
}

/** The agent nodes of a definition, in canvas order. */
export function agentNodesOf(definition: FlowDefinition): FlowAgentNode[] {
  return definition.nodes;
}

/** A node's call: the node an edge out of it leads to, and whether the node's agent must hand off to it (a required edge) or may (an optional one). */
export interface FlowCall {
  node: FlowAgentNode;
  required: boolean;
}

/**
 * The calls of the node `fromNodeId`, in edge order. Fixed: every edge out of it that leads to an agent node. Orchestrated: the entry's
 * task-mode permissions (permissionsOf), each a call it may make, never one it must; a worker calls nothing. Any other kind: none.
 */
export function callsOf(definition: FlowDefinition, fromNodeId: string): FlowCall[] {
  if (flowKindOf(definition) !== "fixed") {
    return taskCallsOf(definition, fromNodeId);
  }

  return definition.edges.filter((edge) => edge.from === fromNodeId).flatMap((edge) => {
    const node = definition.nodes.find((candidate) => candidate.id === edge.to);

    return node ? [{ node, required: edge.kind === "required" }] : [];
  });
}

// A worker the entry calls in a live session gets no task from it, so only the task-mode permissions become calls.
function taskCallsOf(definition: FlowDefinition, fromNodeId: string): FlowCall[] {
  return permissionsOf(definition, fromNodeId).filter((permission) => permission.mode === "task").map((permission) => ({ node: permission.node, required: false }));
}

/** The node a task of `kind` created by the node `fromNodeId` is for: the first node of that kind it calls (callsOf: required or optional, an orchestrated entry's task-mode workers only); null when the flow names none. */
export function callNodeFor(definition: FlowDefinition, fromNodeId: string, kind: string): FlowAgentNode | null {
  return callsOf(definition, fromNodeId).find((call) => call.node.kind === kind)?.node ?? null;
}
