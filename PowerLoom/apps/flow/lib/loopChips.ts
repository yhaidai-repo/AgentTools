import { DEFAULT_LOOP_MAX, MOST_LOOP_ROUNDS, flowLoopsOf } from "@powerloom/core/src/flowLoops";
import type { FlowLoop } from "@powerloom/core/src/models/FlowLoop";
import type { Area } from "@/models/Area";
import type { CanvasNode } from "@/models/CanvasNode";
import type { FlowEdge, FlowNode } from "@/models/FlowDefinition";
import { savedShape } from "@/models/FlowDefinition";
import type { LoopChip } from "@/models/LoopChip";
import type { LoopChipNote } from "@/models/LoopChipNote";
import type { PipelineNode } from "@/models/PipelineNode";
import type { Point } from "@/models/Point";
import type { WorkspaceLoops } from "@/models/WorkspaceLoops";
import { loopChipPlace } from "./loopChipPlace";
import { LOOP_CHIP_SIZE, READ_ONLY_CHIP_SIZE } from "./loopChipRoom";
import { namedProblems } from "./problemLines";
import { NODE_HEIGHT, NODE_WIDTH, canvasId, canvasPrefix, childrenOf, edgesOf, isPipeline } from "./workspace";

export const LEAST_LOOP_MAX = 1;
export const MOST_LOOP_MAX = MOST_LOOP_ROUNDS;

const COORDINATOR_TEXT = "Coordinator decides";
const COORDINATOR_TITLE = "The Coordinator sends work back as often as it needs, within its run limits and budgets";

/**
 * The loops of every pipeline, found once per change (one pass over each pipeline's calls): a chip on the closing call of each loop of an
 * expanded pipeline, and the id of every call of a fixed pipeline that closes a loop. A fixed pipeline's chip holds the maximum; one whose
 * calls break a loop rule (a required call out of a loop, say, would still be refused) gets a read-only chip naming the problem, and a
 * Coordinator flow's chip says the Coordinator decides. A chip sits on the closing call's path, clear of the cards.
 */
export function workspaceLoops(nodes: readonly CanvasNode[], edges: readonly FlowEdge[], collapsed: ReadonlySet<string>): WorkspaceLoops {
  const found = nodes.filter(isPipeline).map((group) => pipelineLoops(partsOf(group, childrenOf(nodes, group.id), edgesOf(edges, group.id))));

  return {
    chips: found.filter((pipeline) => !collapsed.has(pipeline.id)).flatMap((pipeline) => pipeline.chips),
    closingEdgeIds: new Set(found.flatMap((pipeline) => pipeline.closing)),
  };
}

/** The chips with the search's dimming applied (the chip fades with its pipeline). */
export function dimmedChips(chips: readonly LoopChip[], dimmed: ReadonlySet<string>): LoopChip[] {
  return chips.map((chip) => (dimmed.has(chip.pipelineId) === chip.dimmed ? chip : { ...chip, dimmed: dimmed.has(chip.pipelineId) }));
}

interface PipelineLoops {
  id: string;
  chips: LoopChip[];
  closing: string[];
}

/** One open pipeline as the chips need it: where its frame is, its cards (in flow coordinates too) and its calls. */
interface PipelineParts {
  id: string;
  orchestrated: boolean;
  origin: Point;
  children: FlowNode[];
  edges: FlowEdge[];
  cards: Area[];
}

function partsOf(group: PipelineNode, children: FlowNode[], edges: FlowEdge[]): PipelineParts {
  const origin = group.position;

  return { id: group.id, orchestrated: group.data.kind === "orchestrated", origin, children, edges, cards: children.map((child) => cardArea(origin, child)) };
}

function pipelineLoops(parts: PipelineParts): PipelineLoops {
  const { loops, problem } = flowLoopsOf(savedShape(parts.children, parts.edges, canvasPrefix(parts.id)));
  const closing = parts.orchestrated ? [] : loops.map((loop) => canvasId(parts.id, loop.closingEdge));

  return { id: parts.id, chips: chipsOf(parts, loops, problem), closing };
}

function chipsOf(parts: PipelineParts, loops: FlowLoop[], problem: string | null): LoopChip[] {
  if (parts.orchestrated) {
    return loops.map((loop) => chipOf(parts, loop, { text: COORDINATOR_TEXT, title: COORDINATOR_TITLE }));
  }

  if (problem === null) {
    return loops.map((loop) => chipOf(parts, loop, null));
  }

  return problemChipsOf(parts, loops, problem);
}

// A problem that leaves loops (a call out of one) sits on each loop's closing call; one that names the call (a closing call that is required) sits on it.
function problemChipsOf(parts: PipelineParts, loops: FlowLoop[], problem: string): LoopChip[] {
  const note = problemNoteOf(parts, problem);

  if (loops.length > 0) {
    return loops.map((loop) => chipOf(parts, loop, note));
  }

  const named = namedEdgeOf(parts, problem);

  return named === null ? [] : [chipAt(parts, named, [], note)];
}

// The problem as core words it with the cards named as they are drawn; the chip keeps the rule and leaves the reason in the tooltip.
function problemNoteOf(parts: PipelineParts, problem: string): LoopChipNote {
  const cards = new Map(parts.children.map((child) => [child.id.slice(canvasPrefix(parts.id).length), `${child.data.agentLabel} (${child.data.kind})`]));
  const [full] = namedProblems([problem], cards);
  const short = namedProblems([problem.replace(/ \(the agent .*$/, "")], cards)[0];

  return { text: short, title: full === short ? null : full };
}

// The call a problem is about: the one it names ("Edge "e2": …"), else, for a problem naming the loop's cards, the call back into the first of them.
function namedEdgeOf(parts: PipelineParts, problem: string): string | null {
  const edgeId = /^Edge "([^"]*)"/.exec(problem)?.[1];

  if (edgeId !== undefined) {
    return existingEdgeId(parts, canvasId(parts.id, edgeId));
  }

  const [first, ...others] = [...problem.matchAll(/"([^"]*)"/g)].map((match) => canvasId(parts.id, match[1]));
  const back = parts.edges.find((edge) => edge.target === first && others.includes(edge.source));

  return back === undefined ? null : back.id;
}

function existingEdgeId(parts: PipelineParts, edgeId: string): string | null {
  return parts.edges.some((edge) => edge.id === edgeId) ? edgeId : null;
}

function chipOf(parts: PipelineParts, loop: FlowLoop, note: LoopChipNote | null): LoopChip {
  return { ...chipAt(parts, canvasId(parts.id, loop.closingEdge), cardWordsOf(parts, loop), note), max: loop.max };
}

function chipAt(parts: PipelineParts, edgeId: string, cards: string[], note: LoopChipNote | null): LoopChip {
  const handles = handlePointsOf(parts, edgeId);
  const spot = loopChipPlace(handles.source, handles.target, parts.cards, undefined, note === null ? LOOP_CHIP_SIZE : READ_ONLY_CHIP_SIZE);

  return { edgeId, pipelineId: parts.id, max: DEFAULT_LOOP_MAX, x: spot.x, y: spot.y, cards, note, dimmed: false };
}

// Where the closing call leaves its card (the right side's middle) and enters the first one (the left side's middle), in flow coordinates.
function handlePointsOf(parts: PipelineParts, edgeId: string): { source: Point; target: Point } {
  const closing = parts.edges.find((edge) => edge.id === edgeId);
  const decider = parts.children.find((child) => child.id === closing?.source);
  const entry = parts.children.find((child) => child.id === closing?.target);
  const from = decider ? cardArea(parts.origin, decider) : { x: parts.origin.x, y: parts.origin.y, width: 0, height: NODE_HEIGHT };
  const to = entry ? cardArea(parts.origin, entry) : from;

  return { source: { x: from.x + from.width, y: from.y + from.height / 2 }, target: { x: to.x, y: to.y + to.height / 2 } };
}

// What each card of the loop says, in the loop's order: its agent and the task kind it handles.
function cardWordsOf(parts: PipelineParts, loop: FlowLoop): string[] {
  const prefix = canvasPrefix(parts.id);

  return loop.nodes.map((nodeId) => parts.children.find((child) => child.id === prefix + nodeId)).map((child) => (child ? `${child.data.agentLabel} (${child.data.kind})` : ""));
}

function cardArea(origin: Point, card: FlowNode): Area {
  return { x: origin.x + card.position.x, y: origin.y + card.position.y, width: NODE_WIDTH, height: NODE_HEIGHT };
}

/** The maximum a typed text stands for: a whole number from 1 to 20; null for anything else (a half-typed or empty field). */
export function loopMaxOf(text: string): number | null {
  const value = Number(text);

  return text.trim() !== "" && Number.isInteger(value) && value >= LEAST_LOOP_MAX && value <= MOST_LOOP_MAX ? value : null;
}
