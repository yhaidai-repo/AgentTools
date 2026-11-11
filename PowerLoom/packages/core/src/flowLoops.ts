import type { CallRound } from "./models/CallRound";
import type { FlowDefinition, FlowEdge } from "./models/FlowDefinition";
import type { FlowLoop } from "./models/FlowLoop";

// The loops of a definition (PowerLoom Flow, loops): a closed circle of calls between agent nodes, mirrored by the backend's
// FlowLoops. Each one is found from the edges alone, so a stored definition can never disagree with its own edges; the only
// thing a caller sets is the maximum rounds (`loops[].max`, found by the closing edge's id, 3 when left out). A definition
// holds the loops its `loops` name (a save writes them all): one saved before loops has none, so an execution running at
// deploy keeps working as it did.
//   - The circle is entered at one node, the entry: the node the execution starts at or the one a call from outside leads into.
//   - The call from the circle's last node (the decider) back into the entry is the closing edge and must be optional: that
//     agent decides whether to go another round, and in the last round it may only hand on or stop.
//   - Every other call out of a loop node to a node outside it (a hand-on) must be optional too.
//   - Overlapping or nested cycles are refused (v1): every node of a loop has exactly one call in and one out inside it.
//   - A cycle of required edges only is refused earlier ("Required edges form a cycle").

export const DEFAULT_LOOP_MAX = 3;
export const MOST_LOOP_ROUNDS = 20;

// The save rules about loops as this module words them (and the backend's FlowLoops, word for word), for a page that must tell
// them from any other problem: the Flow app keeps them on the pipeline. flowLoops.test.ts builds every message and checks it matches.
const LOOP_PROBLEM_PATTERNS: readonly RegExp[] = [
  /^Required edges form a cycle through "/,
  /^Nodes ("[^"]*"(, )?)+ form cycles that overlap or nest; a loop must be one circle of calls that shares no node with another\.$/,
  /^The loop through ("[^"]*"(, )?)+ has (no way in|more than one way in \(("[^"]*"(, )?)+\)); make its first call required so it is entered at one node\.$/,
  /^Edge "[^"]*": the call from "[^"]*" back to "[^"]*" closes a loop, so it must be optional \(the agent of "[^"]*" decides whether to go another round\)\.$/,
  /^Edge "[^"]*": the call from "[^"]*" to "[^"]*" leaves a loop, so it must be optional \(the agent decides when to leave\)\.$/,
  /^The loop through ("[^"]*"(, )?)+: the maximum rounds \(passes through the loop in total\) is a whole number from 1 to \d+ \(got .*\)\.$/,
];

/** Whether a problem line is one of the save rules about loops (a cycle of required calls, overlapping loops, two ways in, a call back or out that isn't optional, a maximum out of range). */
export function isLoopProblem(message: string): boolean {
  return LOOP_PROBLEM_PATTERNS.some((pattern) => pattern.test(message));
}

/** The loops of a definition, or the first rule they break (what a save checks). */
export function flowLoopsOf(definition: FlowDefinition): { loops: FlowLoop[]; problem: string | null } {
  const edges = forwardEdges(definition);
  const loops: FlowLoop[] = [];

  for (const circle of cyclicGroups(definition, edges)) {
    const found = loopOf(definition, circle, edges);

    if (typeof found === "string") {
      return { loops: [], problem: found };
    }

    loops.push(found);
  }

  return { loops, problem: exitProblemOf(loops, edges) };
}

/** Every loop the edges form that can be built; one a rule refuses is left out. */
export function detectedLoopsOf(definition: FlowDefinition): FlowLoop[] {
  const edges = forwardEdges(definition);

  return cyclicGroups(definition, edges).map((circle) => loopOf(definition, circle, edges)).filter((found): found is FlowLoop => typeof found !== "string");
}

/** The loops the definition holds: the detected ones its `loops` name by their closing edge (none for a flow saved before loops). */
export function storedLoopsOf(definition: FlowDefinition): FlowLoop[] {
  const named = new Set((definition.loops ?? []).map((loop) => loop.closingEdge));

  return detectedLoopsOf(definition).filter((loop) => named.has(loop.closingEdge));
}

/** The loop a node is part of; null for a node outside any loop. */
export function loopOfNode(definition: FlowDefinition, nodeId: string): FlowLoop | null {
  return storedLoopsOf(definition).find((loop) => loop.nodes.includes(nodeId)) ?? null;
}

/** A task key: round 1 keeps the plain key (every flow task made before loops has it); a later round of a loop's node adds ":r<round>". */
export function flowTaskKey(executionId: string, nodeId: string, round: number | null = null): string {
  const plain = `${executionId}:${nodeId}`;

  return round !== null && round >= 2 ? `${plain}:r${round}` : plain;
}

/** The round a key stands for in the node's key family ("FX-1:review" is round 1, "FX-1:review:r2" round 2); null when the key is another node's. */
export function roundOfKey(key: unknown, executionId: string, nodeId: string): number | null {
  const plain = flowTaskKey(executionId, nodeId);

  if (key === plain) {
    return 1;
  }

  if (typeof key !== "string" || !key.startsWith(`${plain}:r`)) {
    return null;
  }

  const later = key.slice(plain.length + 2);
  const round = Number(later);

  return Number.isInteger(round) && round >= 2 && String(round) === later ? round : null;
}

/** The round a task's data says it belongs to (1 when it has none). */
export function roundOfData(data: unknown): number {
  const round = (data as { flowRound?: unknown } | null)?.flowRound;

  return typeof round === "number" && Number.isInteger(round) && round >= 1 ? round : 1;
}

/**
 * The round of the task a call from `fromNodeId` (whose own task is in round `senderRound`) makes or joins at `toNodeId`: the
 * next round for the call that closes the loop, the same round for another call inside it, round 1 for a call from outside.
 * The closing call is refused past the loop's maximum.
 */
export function callRound(definition: FlowDefinition, fromNodeId: string, toNodeId: string, senderRound: number): CallRound {
  const loop = loopOfNode(definition, toNodeId);

  if (!loop) {
    return { round: null, refusal: null };
  }

  if (!loop.nodes.includes(fromNodeId)) {
    return { round: 1, refusal: null };
  }

  if (!isClosingCall(loop, definition, fromNodeId, toNodeId)) {
    return { round: senderRound, refusal: null };
  }

  const next = senderRound + 1;

  return next > loop.max ? { round: null, refusal: lastRoundRefusal(loop, fromNodeId, toNodeId, senderRound) } : { round: next, refusal: null };
}

/**
 * What a call from a loop's node is for the loop: "back" (the call that closes it, another round) or "on" (a call to a node outside
 * it, the loop ends); null for a call inside the loop and for a node outside any loop.
 */
export function loopCallOf(definition: FlowDefinition, fromNodeId: string, toNodeId: string): "back" | "on" | null {
  const loop = loopOfNode(definition, fromNodeId);

  if (!loop) {
    return null;
  }

  if (isClosingCall(loop, definition, fromNodeId, toNodeId)) {
    return "back";
  }

  return loop.nodes.includes(toNodeId) ? null : "on";
}

/** Whether a node's task is in the last round of its loop and its agent is the one deciding whether to go another (it can only hand on or stop). */
export function isLastRoundDecider(loop: FlowLoop, nodeId: string, round: number): boolean {
  return loop.decider === nodeId && round >= loop.max;
}

function isClosingCall(loop: FlowLoop, definition: FlowDefinition, fromNodeId: string, toNodeId: string): boolean {
  return definition.edges.some((edge) => edge.id === loop.closingEdge && edge.from === fromNodeId && edge.to === toNodeId);
}

function lastRoundRefusal(loop: FlowLoop, fromNodeId: string, toNodeId: string, round: number): string {
  return `The loop through ${quoted(loop.nodes)} is at its last round (${round} of ${loop.max}): "${fromNodeId}" can't hand back to "${toNodeId}". Hand on to the step after the loop, or stop.`;
}

function forwardEdges(definition: FlowDefinition): FlowEdge[] {
  const ids = new Set(definition.nodes.map((node) => node.id));

  return definition.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to) && edge.from !== edge.to);
}

function loopOf(definition: FlowDefinition, circle: string[], edges: FlowEdge[]): FlowLoop | string {
  const inside = edges.filter((edge) => circle.includes(edge.from) && circle.includes(edge.to));

  if (!isSingleCircle(circle, inside)) {
    return `Nodes ${quoted(circle)} form cycles that overlap or nest; a loop must be one circle of calls that shares no node with another.`;
  }

  const entries = circle.filter((node) => isEntry(node, circle, edges, inside));

  if (entries.length !== 1) {
    return entryProblem(circle, entries);
  }

  return closedLoopOf(definition, entries[0], inside);
}

function entryProblem(circle: string[], entries: string[]): string {
  const ways = entries.length === 0 ? "no way in" : `more than one way in (${quoted(entries)})`;

  return `The loop through ${quoted(circle)} has ${ways}; make its first call required so it is entered at one node.`;
}

// The loop from its entry: the call back into the entry closes it (optional), and the maximum rounds comes from the definition's `loops`.
function closedLoopOf(definition: FlowDefinition, entry: string, inside: FlowEdge[]): FlowLoop | string {
  const ordered = orderedFrom(entry, inside);
  const closing = inside.find((edge) => edge.to === entry) as FlowEdge;

  if (closing.kind !== "optional") {
    return `Edge "${closing.id}": the call from "${closing.from}" back to "${closing.to}" closes a loop, so it must be optional (the agent of "${closing.from}" decides whether to go another round).`;
  }

  const max = definition.loops?.find((loop) => loop.closingEdge === closing.id)?.max ?? DEFAULT_LOOP_MAX;

  if (!Number.isInteger(max) || max < 1 || max > MOST_LOOP_ROUNDS) {
    return `The loop through ${quoted(ordered)}: the maximum rounds (passes through the loop in total) is a whole number from 1 to ${MOST_LOOP_ROUNDS} (got ${max}).`;
  }

  return { nodes: ordered, entry, closingEdge: closing.id, decider: closing.from, max };
}

// A required call from a loop's node to a node outside it would make the agent leave the loop in every round.
function exitProblemOf(loops: FlowLoop[], edges: FlowEdge[]): string | null {
  const edge = edges.find((candidate) => candidate.kind === "required" && loops.some((loop) => loop.nodes.includes(candidate.from) && !loop.nodes.includes(candidate.to)));

  return edge ? `Edge "${edge.id}": the call from "${edge.from}" to "${edge.to}" leaves a loop, so it must be optional (the agent decides when to leave).` : null;
}

// Every node has one call in and one out inside the group, so the group is one circle and the order is unambiguous.
function isSingleCircle(circle: string[], inside: FlowEdge[]): boolean {
  return inside.length === circle.length && circle.every((node) => inside.filter((edge) => edge.from === node).length === 1 && inside.filter((edge) => edge.to === node).length === 1);
}

// The node the execution enters the circle at: a call from outside leads into it, or nothing but the circle's optional call
// does (so it is a start node: startNodesOf).
function isEntry(node: string, circle: string[], edges: FlowEdge[], inside: FlowEdge[]): boolean {
  const fromOutside = edges.some((edge) => edge.to === node && !circle.includes(edge.from));

  return fromOutside || (inside.find((edge) => edge.to === node) as FlowEdge).kind === "optional";
}

function orderedFrom(entry: string, inside: FlowEdge[]): string[] {
  const ordered = [entry];

  for (let next = (inside.find((edge) => edge.from === entry) as FlowEdge).to; next !== entry; next = (inside.find((edge) => edge.from === next) as FlowEdge).to) {
    ordered.push(next);
  }

  return ordered;
}

// The groups of two or more nodes that can reach each other (Tarjan), in the definition's node order.
function cyclicGroups(definition: FlowDefinition, edges: FlowEdge[]): string[][] {
  const order = definition.nodes.map((node) => node.id);
  const groups = new StronglyConnected(edges).groups(order);

  return groups.filter((group) => group.length > 1).map((group) => order.filter((node) => group.includes(node))).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
}

class StronglyConnected {
  private readonly index = new Map<string, number>();
  private readonly low = new Map<string, number>();
  private readonly stack: string[] = [];
  private readonly found: string[][] = [];

  constructor(private readonly edges: FlowEdge[]) {}

  groups(order: string[]): string[][] {
    for (const node of order) {
      if (!this.index.has(node)) {
        this.visit(node);
      }
    }

    return this.found;
  }

  private visit(node: string): void {
    this.index.set(node, this.index.size);
    this.low.set(node, this.index.get(node) as number);
    this.stack.push(node);

    for (const edge of this.edges.filter((candidate) => candidate.from === node)) {
      this.follow(node, edge.to);
    }

    if (this.low.get(node) === this.index.get(node)) {
      this.found.push(this.popped(node));
    }
  }

  private follow(node: string, target: string): void {
    if (!this.index.has(target)) {
      this.visit(target);
      this.low.set(node, Math.min(this.low.get(node) as number, this.low.get(target) as number));

      return;
    }

    if (this.stack.includes(target)) {
      this.low.set(node, Math.min(this.low.get(node) as number, this.index.get(target) as number));
    }
  }

  private popped(root: string): string[] {
    const group: string[] = [];
    let member: string;

    do {
      member = this.stack.pop() as string;
      group.push(member);
    } while (member !== root);

    return group;
  }
}

function quoted(nodes: string[]): string {
  return nodes.map((node) => `"${node}"`).join(", ");
}
