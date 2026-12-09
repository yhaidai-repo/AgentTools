import { storedLoopsOf } from "@powerloom/core/src/flowLoops";
import { entryNodeOf, permissionsOf } from "@powerloom/core/src/flowPermissions";
import { flowKindOf } from "@powerloom/core/src/models/FlowKind";
import type { FlowLoop } from "@powerloom/core/src/models/FlowLoop";
import type { FlowPermission } from "@powerloom/core/src/models/FlowPermission";
import type { Area } from "@/models/Area";
import type { DiagramCard } from "@/models/DiagramCard";
import type { DiagramConnector } from "@/models/DiagramConnector";
import type { DiagramLayout } from "@/models/DiagramLayout";
import type { DiagramLoopChip } from "@/models/DiagramLoopChip";
import type { SavedDefinition, SavedEdge, SavedNode } from "@/models/FlowDefinition";
import { diagramLoopChipPlace, diagramRouteOf } from "./diagramRoutes";
import { LOOP_CHIP_SIZE } from "./loopChipRoom";
import { topologicalOrder } from "./stations";

// The diagram of an execution card on the Executions page: every step stands where the editor saved it (its `position`), fixed
// and orchestrated flows alike. A step without a saved position is placed by the fallback layout: a step sits one column after
// the latest step that feeds it, steps that run in parallel stack in one column, each column centred on the tallest, and the
// columns start to the right of the positioned cards. The connections run as the canvas's do (lib/diagramRoutes); the diagram
// grows only by what a loop's arc and chip, or a lane past the cards, reach beyond them. An orchestrated flow draws what its
// entry may call, the entry's own calls dashed and the calls between workers as saved.

export const CARD_WIDTH = 156;
export const CARD_HEIGHT = 66;
// Wide enough for a connection to read as a line between steps and to carry its gate marker clear of both cards.
const COLUMN_GAP = 80;
const ROW_GAP = 20;

// Laid out twice: the first pass finds how far the routes and chips reach beyond the cards, the second moves the cards by that much.
export function diagramLayoutOf(definition: SavedDefinition): DiagramLayout {
  const unmoved = cardsOf(definition);
  const room = roomOf(unmoved, drawingOf(definition, unmoved));
  const cards = unmoved.map((card) => ({ ...card, x: card.x - room.x, y: card.y - room.y }));

  return { width: room.width, height: room.height, cards, ...drawingOf(definition, cards) };
}

/** The node ids by column, left to right; within a column in the flow's run order. */
export function diagramColumnsOf(definition: SavedDefinition): string[][] {
  return flowKindOf(definition) === "orchestrated" ? permissionColumnsOf(definition) : orderColumnsOf(definition);
}

// The entry, then every other agent in one column: no worker comes after another.
function permissionColumnsOf(definition: SavedDefinition): string[][] {
  const [first, ...others] = topologicalOrder(definition);
  const columns = [first === undefined ? [] : [first], others];

  return columns.filter((column) => column.length > 0);
}

function orderColumnsOf(definition: SavedDefinition): string[][] {
  const order = topologicalOrder(definition);
  const columns = new Map<string, number>();

  for (const nodeId of order) {
    columns.set(nodeId, columnOf(nodeId, definition.edges, columns));
  }

  const count = Math.max(-1, ...columns.values()) + 1;

  return Array.from({ length: count }, (_, index) => order.filter((nodeId) => columns.get(nodeId) === index));
}

// An edge from a step not placed yet closes a loop back; it does not move the step to the right.
function columnOf(nodeId: string, edges: readonly SavedEdge[], placed: ReadonlyMap<string, number>): number {
  const afterFeeders = edges.filter((edge) => edge.to === nodeId && placed.has(edge.from)).map((edge) => (placed.get(edge.from) ?? 0) + 1);

  return Math.max(0, ...afterFeeders);
}

function columnCards(column: readonly string[], x: number, height: number, agents: ReadonlyMap<string, string>): DiagramCard[] {
  return column.map((nodeId, row) => ({ nodeId, agentId: agents.get(nodeId) ?? nodeId, x, y: rowY(row, column.length, height) }));
}

function cardsOf(definition: SavedDefinition): DiagramCard[] {
  const positioned = positionedCardsOf(definition);

  return [...positioned, ...unpositionedCardsOf(definition, positioned)];
}

function positionedCardsOf(definition: SavedDefinition): DiagramCard[] {
  return definition.nodes.filter(hasPosition).map((node) => ({ nodeId: node.id, agentId: node.agent, x: node.position.x, y: node.position.y }));
}

function hasPosition(node: SavedNode): node is SavedNode & { position: { x: number; y: number } } {
  return node.position !== undefined && node.position !== null;
}

function unpositionedCardsOf(definition: SavedDefinition, positioned: readonly DiagramCard[]): DiagramCard[] {
  const placed = new Set(positioned.map((card) => card.nodeId));
  const columns = diagramColumnsOf(definition).map((column) => column.filter((nodeId) => !placed.has(nodeId))).filter((column) => column.length > 0);
  const height = Math.max(0, ...columns.map((column) => columnHeight(column.length)));
  const left = positioned.length === 0 ? 0 : Math.max(...positioned.map((card) => card.x + CARD_WIDTH)) + COLUMN_GAP;
  const agents = new Map(definition.nodes.map((node) => [node.id, node.agent]));

  return columns.flatMap((column, index) => columnCards(column, left + columnX(index), height, agents));
}

/** The connections and the loop chips, routed past the cards where they stand. */
function drawingOf(definition: SavedDefinition, cards: readonly DiagramCard[]): Pick<DiagramLayout, "connectors" | "loops"> {
  const areas = new Map(cards.map((card) => [card.nodeId, cardArea(card)]));

  return { connectors: drawnEdgesOf(definition).flatMap((edge) => connectorOf(edge, areas)), loops: storedLoopsOf(definition).flatMap((loop) => loopChipOf(loop, definition.edges, areas)) };
}

// A fixed flow draws its edges as saved. An orchestrated flow draws what its entry may call: the entry's own calls as optional calls, the calls between workers as saved.
function drawnEdgesOf(definition: SavedDefinition): readonly SavedEdge[] {
  if (flowKindOf(definition) !== "orchestrated") {
    return definition.edges;
  }

  const entry = entryNodeOf(definition);

  return entry === null ? [] : permissionsOf(definition, entry.id).flatMap((permission) => permissionEdgeOf(definition, permission));
}

function permissionEdgeOf(definition: SavedDefinition, permission: FlowPermission): SavedEdge[] {
  const saved = definition.edges.find((edge) => edge.id === permission.edgeId);

  if (saved === undefined) {
    return [];
  }

  return [permission.from === entryNodeOf(definition)?.id ? { ...saved, kind: "optional" } : saved];
}

function connectorOf(edge: SavedEdge, areas: ReadonlyMap<string, Area>): DiagramConnector[] {
  const from = areas.get(edge.from);
  const to = areas.get(edge.to);

  if (!from || !to) {
    return [];
  }

  const route = diagramRouteOf(from, to, [...areas.values()]);

  return [{ id: edge.id, kind: edge.kind, from: edge.from, to: edge.to, path: route.path, midpoint: route.midpoint, bounds: route.bounds }];
}

function loopChipOf(loop: FlowLoop, edges: readonly SavedEdge[], areas: ReadonlyMap<string, Area>): DiagramLoopChip[] {
  const closing = edges.find((edge) => edge.id === loop.closingEdge);
  const from = closing ? areas.get(closing.from) : undefined;
  const to = closing ? areas.get(closing.to) : undefined;

  if (!from || !to) {
    return [];
  }

  const spot = diagramLoopChipPlace(from, to, [...areas.values()]);

  return [{ edgeId: loop.closingEdge, max: loop.max, x: spot.x, y: spot.y }];
}

// Everything the diagram draws: the cards, the routes (an arc swings past the cards' outer edge) and the chips.
function roomOf(cards: readonly DiagramCard[], drawing: Pick<DiagramLayout, "connectors" | "loops">): Area {
  const reached = [...cards.map(cardArea), ...drawing.loops.map(chipArea), ...drawing.connectors.map((connector) => connector.bounds)];

  return reached.length === 0 ? { x: 0, y: 0, width: 0, height: 0 } : enclosing(reached);
}

function enclosing(areas: readonly Area[]): Area {
  const x = Math.min(...areas.map((area) => area.x));
  const y = Math.min(...areas.map((area) => area.y));

  return { x, y, width: Math.max(...areas.map((area) => area.x + area.width)) - x, height: Math.max(...areas.map((area) => area.y + area.height)) - y };
}

function cardArea(card: DiagramCard): Area {
  return { x: card.x, y: card.y, width: CARD_WIDTH, height: CARD_HEIGHT };
}

function chipArea(chip: DiagramLoopChip): Area {
  return { x: chip.x - LOOP_CHIP_SIZE.width / 2, y: chip.y - LOOP_CHIP_SIZE.height / 2, width: LOOP_CHIP_SIZE.width, height: LOOP_CHIP_SIZE.height };
}

function columnX(index: number): number {
  return index * (CARD_WIDTH + COLUMN_GAP);
}

function rowY(row: number, rowCount: number, height: number): number {
  return (height - columnHeight(rowCount)) / 2 + row * (CARD_HEIGHT + ROW_GAP);
}

function columnHeight(rowCount: number): number {
  return rowCount * CARD_HEIGHT + Math.max(0, rowCount - 1) * ROW_GAP;
}
