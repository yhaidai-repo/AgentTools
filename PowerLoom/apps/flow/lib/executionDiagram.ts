import type { DiagramCard } from "@/models/DiagramCard";
import type { DiagramConnector } from "@/models/DiagramConnector";
import type { DiagramLayout } from "@/models/DiagramLayout";
import type { SavedDefinition, SavedEdge } from "@/models/FlowDefinition";
import { topologicalOrder } from "./stations";

// The diagram of an execution card on the Executions page: a fixed left-to-right layout in the order the flow runs its
// steps, independent of the editor's saved positions. A step sits one column after the latest step that feeds it, so
// steps that run in parallel stack in one column, each column centred on the tallest.

export const CARD_WIDTH = 156;
export const CARD_HEIGHT = 66;
const COLUMN_GAP = 32;
const ROW_GAP = 12;

/** The widest diagram a grid cell holds: the cell's 420px minimum (executions-cards.css) less the card body's side padding. */
const CELL_DIAGRAM_WIDTH = 420 - 2 * 16;

export function diagramLayoutOf(definition: SavedDefinition): DiagramLayout {
  const columns = diagramColumnsOf(definition);
  const height = Math.max(0, ...columns.map((column) => columnHeight(column.length)));
  const agents = new Map(definition.nodes.map((node) => [node.id, node.agent]));
  const cards = columns.flatMap((column, index) => columnCards(column, columnX(index), height, agents));

  return { width: diagramWidth(columns.length), height, cards, connectors: connectorsOf(definition.edges, cards) };
}

/** True when the diagram fits one cell of the cards grid; a longer pipeline's card spans the row. */
export function fitsGridCell(layout: Pick<DiagramLayout, "width">): boolean {
  return layout.width <= CELL_DIAGRAM_WIDTH;
}

/** The node ids by column, left to right; within a column in the flow's run order. */
export function diagramColumnsOf(definition: SavedDefinition): string[][] {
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

function connectorsOf(edges: readonly SavedEdge[], cards: readonly DiagramCard[]): DiagramConnector[] {
  const spots = new Map(cards.map((card) => [card.nodeId, card]));

  return edges.flatMap((edge) => connectorOf(edge, spots.get(edge.from), spots.get(edge.to)));
}

function connectorOf(edge: SavedEdge, from: DiagramCard | undefined, to: DiagramCard | undefined): DiagramConnector[] {
  if (!from || !to) {
    return [];
  }

  return [{ id: edge.id, kind: edge.kind, x1: from.x + CARD_WIDTH, y1: from.y + CARD_HEIGHT / 2, x2: to.x, y2: to.y + CARD_HEIGHT / 2 }];
}

function diagramWidth(columnCount: number): number {
  return columnCount * CARD_WIDTH + Math.max(0, columnCount - 1) * COLUMN_GAP;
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
