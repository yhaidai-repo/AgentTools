import { MOST_LOOP_ROUNDS, flowLoopsOf } from "@powerloom/core/src/flowLoops";
import type { FlowLoop } from "@powerloom/core/src/models/FlowLoop";
import type { Area } from "@/models/Area";
import type { CanvasNode } from "@/models/CanvasNode";
import type { FlowEdge, FlowNode } from "@/models/FlowDefinition";
import { savedShape } from "@/models/FlowDefinition";
import type { LoopChip } from "@/models/LoopChip";
import type { Point } from "@/models/Point";
import type { WorkspaceLoops } from "@/models/WorkspaceLoops";
import { loopChipPlace } from "./loopChipPlace";
import { NODE_HEIGHT, NODE_WIDTH, canvasId, canvasPrefix, childrenOf, edgesOf, isPipeline } from "./workspace";

export const LEAST_LOOP_MAX = 1;
export const MOST_LOOP_MAX = MOST_LOOP_ROUNDS;

/**
 * The loops of every fixed pipeline (an orchestrated flow has none), found once per change (one pass over each pipeline's calls): a chip for each loop of an expanded
 * pipeline whose calls pass the loop rules (a required call out of a loop, say, would still be refused, so there is no chip until it
 * is optional), and the id of every call that closes a loop. A chip sits on the closing call's path, clear of the cards.
 */
export function workspaceLoops(nodes: readonly CanvasNode[], edges: readonly FlowEdge[], collapsed: ReadonlySet<string>): WorkspaceLoops {
  const ordered = nodes.filter(isPipeline).filter((group) => group.data.kind !== "orchestrated");
  const found = ordered.map((group) => pipelineLoops(group.id, group.position, childrenOf(nodes, group.id), edgesOf(edges, group.id)));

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
  origin: Point;
  children: FlowNode[];
  edges: FlowEdge[];
  cards: Area[];
}

function pipelineLoops(pipelineId: string, origin: Point, children: FlowNode[], edges: FlowEdge[]): PipelineLoops {
  const { loops, problem } = flowLoopsOf(savedShape(children, edges, canvasPrefix(pipelineId)));
  const parts: PipelineParts = { id: pipelineId, origin, children, edges, cards: children.map((child) => cardArea(origin, child)) };
  const chips = problem === null ? loops.map((loop) => chipOf(parts, loop)) : [];

  return { id: pipelineId, chips, closing: loops.map((loop) => canvasId(pipelineId, loop.closingEdge)) };
}

function chipOf(parts: PipelineParts, loop: FlowLoop): LoopChip {
  const edgeId = canvasId(parts.id, loop.closingEdge);
  const handles = handlePointsOf(parts, edgeId);
  const spot = loopChipPlace(handles.source, handles.target, parts.cards);

  return { edgeId, pipelineId: parts.id, max: loop.max, x: spot.x, y: spot.y, cards: cardWordsOf(parts, loop), dimmed: false };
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
