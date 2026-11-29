import type { Connection, MarkerType } from "@xyflow/react";
import type { FlowKind } from "@powerloom/core/src/models/FlowKind";
import type { CanvasNode } from "@/models/CanvasNode";
import { DEFAULT_TITLE, fromSavedDefinition, newNodeId, toSavedDefinition, type EdgeKind, type FlowEdge, type FlowNode, type SavedDefinition } from "@/models/FlowDefinition";
import type { FlowAgent } from "@/models/FlowAgent";
import type { FrameRect } from "@/models/FrameRect";
import type { NodeAnchor } from "@/models/NodeAnchor";
import type { OpenedPipeline } from "@/models/OpenedPipeline";
import type { PipelineFrame } from "@/models/PipelineFrame";
import type { PipelineNode } from "@/models/PipelineNode";
import type { PipelineSource } from "@/models/PipelineSource";
import type { Point } from "@/models/Point";
import type { FlowSettings } from "@/models/FlowSettings";
import type { SavedSnapshot } from "@/models/SavedSnapshot";
import type { Size } from "@/models/Size";
import type { WorkspaceView } from "@/models/WorkspaceView";
import { scheduleKey, triggerFilterKey } from "./flowSettings";
import { CHIP_CARD_MARGIN, LOOP_CHIP_SIZE } from "./loopChipRoom";

// The workspace is one React Flow canvas holding every pipeline of the vault. A pipeline is a group node (a frame with
// its header above it); its agents are children with `extent: "parent"`. Everything here is pure: the
// mapping between the saved flows and the canvas, the layout, the dirty check and the search.

export const PIPELINE_TYPE = "pipeline";

export const HEADER_HEIGHT = 40;
export const PIPELINE_GAP = 24;
// Room outside the cards for a loop arc and the chip on it (lib/loopArc): the arc runs half a chip and its margin out, the chip
// reaches another half chip further, and 2 to spare.
export const FRAME_PADDING = LOOP_CHIP_SIZE.height + CHIP_CARD_MARGIN + 2;
export const NODE_WIDTH = 200;
export const NODE_HEIGHT = 40;
// An empty or one-card frame still needs room for its header's name above it and a target to drop agents into.
const MIN_FRAME = { width: 260, height: 80 };
const ROW_STEP = NODE_WIDTH + 60;
const COLLAPSED_HEIGHT = 6;
const ARROW_CLOSED = "arrowclosed" as MarkerType.ArrowClosed;
const NO_OFFSET: Point = { x: 0, y: 0 };
/** Where a pipeline's first card sits in its frame. */
export const FIRST_NODE_SPOT: Point = { x: FRAME_PADDING, y: FRAME_PADDING };

export function canvasPrefix(pipelineId: string): string {
  return `${pipelineId}/`;
}

export function canvasId(pipelineId: string, nodeId: string): string {
  return canvasPrefix(pipelineId) + nodeId;
}

export function isPipeline(node: CanvasNode): node is PipelineNode {
  return node.type === PIPELINE_TYPE;
}

export function pipelineOf(node: CanvasNode): string | null {
  return isPipeline(node) ? node.id : node.parentId ?? null;
}

export function childrenOf(nodes: readonly CanvasNode[], pipelineId: string): FlowNode[] {
  return nodes.filter((node): node is FlowNode => !isPipeline(node) && node.parentId === pipelineId);
}

export function edgesOf(edges: readonly FlowEdge[], pipelineId: string): FlowEdge[] {
  return edges.filter((edge) => edge.id.startsWith(canvasPrefix(pipelineId)));
}

/** The frame hugs the nodes with a small padding; a pipeline grows as its nodes move out. */
export function frameSize(children: readonly { position: Point }[]): Size {
  const right = Math.max(0, ...children.map((child) => child.position.x + NODE_WIDTH));
  const bottom = Math.max(0, ...children.map((child) => child.position.y + NODE_HEIGHT));

  return { width: Math.max(MIN_FRAME.width, right + FRAME_PADDING), height: Math.max(MIN_FRAME.height, bottom + FRAME_PADDING) };
}

// No drag handle: React Flow draws the grab cursor over the whole frame, so the whole frame (and the header on it) moves the pipeline.
// The cards are nodes of their own, drawn over the frame, so a drag that starts on one moves the card.
function groupNode(pipelineId: string, position: Point, kind?: FlowKind): PipelineNode {
  const data = kind === undefined ? { pipelineId } : { pipelineId, kind };

  return { id: pipelineId, type: PIPELINE_TYPE, position, data, deletable: false, selectable: false, draggable: true, zIndex: 0 };
}

function asChild(node: FlowNode, pipelineId: string): FlowNode {
  return { ...node, parentId: pipelineId, extent: "parent" };
}

function shifted(point: Point, by: Point, direction: 1 | -1): Point {
  return { x: point.x + direction * by.x, y: point.y + direction * by.y };
}

/** A card's spot in its frame kept FRAME_PADDING from the frame's top and left edges: the frame's corner moves with the cards only
 *  on reload, so a card nearer the edge would put a loop's arc and chip outside the frame. */
export function insideFrame(spot: Point): Point {
  return { x: Math.max(FRAME_PADDING, spot.x), y: Math.max(FRAME_PADDING, spot.y) };
}

/** The frame's corner in definition coordinates: the smallest node position minus the padding, so every node sits inside it. */
export function frameOrigin(nodes: readonly { position: Point }[]): Point {
  if (nodes.length === 0) {
    return NO_OFFSET;
  }

  return { x: Math.min(...nodes.map((node) => node.position.x)) - FRAME_PADDING, y: Math.min(...nodes.map((node) => node.position.y)) - FRAME_PADDING };
}

/**
 * A saved flow on the canvas. `position` is where the frame's top-left corner is drawn; its nodes sit relative to the frame
 * (definition position minus the frame's origin), and the frame keeps each node's exact definition position.
 */
export function openPipeline(source: PipelineSource, position: Point, agents: ReadonlyMap<string, { label: string; handles: string[] }>): OpenedPipeline {
  const origin = frameOrigin(source.definition.nodes);
  const { nodes, edges } = fromSavedDefinition(source.definition, agents, canvasPrefix(source.id));
  const children = nodes.map((node) => asChild({ ...node, position: shifted(node.position, origin, -1) }, source.id));
  const anchors = new Map(source.definition.nodes.map((node, index): [string, NodeAnchor] => [node.id, { local: children[index].position, definition: node.position }]));

  return { group: groupNode(source.id, position, source.definition.kind), children, edges, frame: { origin, anchors } };
}

/**
 * Every saved flow on the canvas. A flow's `position` is where its definition's (0, 0) sits, so its nodes stay where they
 * were drawn whatever the frame's origin; a flow without one stacks below the others.
 */
export function openPipelines(sources: readonly PipelineSource[], agents: ReadonlyMap<string, { label: string; handles: string[] }>): OpenedPipeline[] {
  const opened = sources.map((source) => openPipeline(source, source.position ? shifted(source.position, frameOrigin(source.definition.nodes), 1) : NO_OFFSET, agents));
  const placed = placePipelines(opened.map((pipeline, index) => ({ id: pipeline.group.id, position: sources[index].position ? pipeline.group.position : null, height: frameSize(pipeline.children).height })));

  return opened.map((pipeline) => ({ ...pipeline, group: { ...pipeline.group, position: placed.get(pipeline.group.id) ?? pipeline.group.position } }));
}

/** What `flow.position` stores for a frame drawn at `framePosition`: where the definition's (0, 0) sits. */
export function flowPositionOf(framePosition: Point, frame: PipelineFrame): Point {
  return shifted(framePosition, frame.origin, -1);
}

/** An unsaved pipeline: an empty frame, for the palette to drop agents into. */
export function newPipeline(draftId: string, position: Point): OpenedPipeline {
  return { group: groupNode(draftId, position), children: [], edges: [], frame: { origin: NO_OFFSET, anchors: new Map() } };
}

export function flattenPipelines(opened: readonly OpenedPipeline[]): { nodes: CanvasNode[]; edges: FlowEdge[] } {
  return { nodes: opened.flatMap((pipeline) => [pipeline.group, ...pipeline.children]), edges: opened.flatMap((pipeline) => pipeline.edges) };
}

function bareId(pipelineId: string, canvasNodeId: string): string {
  return canvasNodeId.slice(canvasPrefix(pipelineId).length);
}

function definitionPosition(child: FlowNode, pipelineId: string, frame: PipelineFrame): Point {
  const anchor = frame.anchors.get(bareId(pipelineId, child.id));
  const unmoved = anchor !== undefined && anchor.local.x === child.position.x && anchor.local.y === child.position.y;

  return unmoved ? anchor.definition : shifted(child.position, frame.origin, 1);
}

/** The definition flow.save gets for one pipeline: its own nodes and edges, the prefix stripped, positions in definition coordinates. */
export function pipelineDefinition(pipelineId: string, nodes: readonly CanvasNode[], edges: readonly FlowEdge[], frame: PipelineFrame): SavedDefinition {
  const children = childrenOf(nodes, pipelineId).map((child) => ({ ...child, position: definitionPosition(child, pipelineId, frame) }));

  return toSavedDefinition(children, edgesOf(edges, pipelineId), canvasPrefix(pipelineId), savedKindOf(nodes, pipelineId));
}

/** The kind the pipeline's flow is saved with; undefined for a fixed flow saved without one. */
export function savedKindOf(nodes: readonly CanvasNode[], pipelineId: string): FlowKind | undefined {
  return nodes.filter(isPipeline).find((group) => group.id === pipelineId)?.data.kind;
}

/** After a save the saved positions are the exact ones: each node's place in the frame is paired with the position that was sent. */
export function frameAfterSave(frame: PipelineFrame, pipelineId: string, nodes: readonly CanvasNode[], saved: SavedDefinition): PipelineFrame {
  const anchors = new Map(childrenOf(nodes, pipelineId).flatMap((child): [string, NodeAnchor][] => {
    const id = bareId(pipelineId, child.id);
    const node = saved.nodes.find((candidate) => candidate.id === id);

    return node ? [[id, { local: child.position, definition: node.position }]] : [];
  }));

  return { origin: frame.origin, anchors };
}

/**
 * A pipeline's canvas as last saved: its nodes and edges rebuilt from the snapshot. The frame stays where the flow's position
 * puts it, though the saved nodes' own origin may differ from the frame's now.
 */
export function revertPipeline(
  nodes: readonly CanvasNode[],
  edges: readonly FlowEdge[],
  pipelineId: string,
  saved: SavedSnapshot,
  frame: PipelineFrame,
  agents: ReadonlyMap<string, { label: string; handles: string[] }>,
): { nodes: CanvasNode[]; edges: FlowEdge[]; frame: PipelineFrame } {
  const group = nodes.find((node): node is PipelineNode => isPipeline(node) && node.id === pipelineId);

  if (!group) {
    return { nodes: [...nodes], edges: [...edges], frame };
  }

  const position = shifted(flowPositionOf(group.position, frame), frameOrigin(saved.definition.nodes), 1);
  const opened = openPipeline({ id: pipelineId, name: saved.name, definition: saved.definition, position: null }, position, agents);
  const others = withoutPipeline(nodes, edges, pipelineId);

  return { nodes: [...others.nodes, { ...group, data: opened.group.data, position }, ...opened.children], edges: [...others.edges, ...opened.edges], frame: opened.frame };
}

/** Every pipeline's frame as drawn: its corner and its size, a collapsed one as high as its header. */
export function frameRects(nodes: readonly CanvasNode[], collapsed: ReadonlySet<string>): FrameRect[] {
  return nodes.filter(isPipeline).map((group) => {
    const size = frameSize(childrenOf(nodes, group.id));

    return { id: group.id, x: group.position.x, y: group.position.y, width: size.width, height: collapsed.has(group.id) ? COLLAPSED_HEIGHT : size.height };
  });
}

export function snapshotOf(name: string, definition: SavedDefinition, settings: FlowSettings): SavedSnapshot {
  return { name: name.trim(), definition, settings };
}

/** A pipeline never saved is always dirty; a saved one when its name, its definition or its settings differ from the snapshot. */
export function isDirty(saved: SavedSnapshot | null, name: string, definition: SavedDefinition, settings: FlowSettings): boolean {
  return saved === null || name.trim() !== saved.name || JSON.stringify(definition) !== JSON.stringify(saved.definition) || settings.trigger !== saved.settings.trigger || settings.approval !== saved.settings.approval || triggerFilterKey(settings) !== triggerFilterKey(saved.settings) || scheduleKey(settings) !== scheduleKey(saved.settings);
}

/** Where each pipeline sits: its own position, else below the lowest one in the order given. */
export function placePipelines(entries: readonly { id: string; position: Point | null; height: number }[]): Map<string, Point> {
  const placed = new Map<string, Point>();

  for (const entry of entries) {
    if (entry.position) {
      placed.set(entry.id, entry.position);
    }
  }

  for (const entry of entries) {
    if (!entry.position) {
      placed.set(entry.id, pointBelow(entries, placed));
    }
  }

  return placed;
}

function pointBelow(entries: readonly { id: string; height: number }[], placed: ReadonlyMap<string, Point>): Point {
  const lowest = [...placed].reduce<{ x: number; bottom: number } | null>((best, [id, point]) => {
    const bottom = point.y + (entries.find((entry) => entry.id === id)?.height ?? 0);

    return best === null || bottom > best.bottom ? { x: point.x, bottom } : best;
  }, null);

  return lowest === null ? { x: 0, y: HEADER_HEIGHT } : { x: lowest.x, y: lowest.bottom + PIPELINE_GAP + HEADER_HEIGHT };
}

/** The point for a pipeline added to the nodes now on the canvas: below the lowest group. */
export function pointBelowCanvas(nodes: readonly CanvasNode[]): Point {
  const groups = nodes.filter(isPipeline);
  const entries = groups.map((group) => ({ id: group.id, position: group.position, height: frameSize(childrenOf(nodes, group.id)).height }));

  return pointBelow(entries, new Map(entries.map((entry) => [entry.id, entry.position])));
}

/**
 * The nodes as drawn: each group sized to its nodes (or to its header when collapsed), a collapsed group's nodes hidden,
 * the search's non-matches dimmed. A node that needs no change is returned as it is, so React Flow skips it.
 */
export function withFrames(nodes: readonly CanvasNode[], view: WorkspaceView): CanvasNode[] {
  return nodes.map((node) => (isPipeline(node) ? framed(node, nodes, view) : shown(node, view)));
}

function framed(group: PipelineNode, nodes: readonly CanvasNode[], view: WorkspaceView): PipelineNode {
  const size = frameSize(childrenOf(nodes, group.id));
  const height = view.collapsed.has(group.id) ? COLLAPSED_HEIGHT : size.height;
  const className = view.dimmed.has(group.id) ? "dimmed" : undefined;

  if (group.width === size.width && group.height === height && group.className === className) {
    return group;
  }

  return { ...group, width: size.width, height, className, style: { ...group.style, width: size.width, height } };
}

function shown(node: FlowNode, view: WorkspaceView): FlowNode {
  const hidden = node.parentId !== undefined && view.collapsed.has(node.parentId);
  const className = node.parentId !== undefined && view.dimmed.has(node.parentId) ? "dimmed" : undefined;

  return Boolean(node.hidden) === hidden && node.className === className ? node : { ...node, hidden, className };
}

/** The expanded pipeline whose frame holds the point (flow coordinates); null outside every frame. */
export function pipelineAt(nodes: readonly CanvasNode[], point: Point, collapsed: ReadonlySet<string>): string | null {
  const hit = nodes.filter(isPipeline).filter((group) => !collapsed.has(group.id) && frameHolds(group, childrenOf(nodes, group.id), point));

  return hit.length > 0 ? hit[hit.length - 1].id : null;
}

function frameHolds(group: PipelineNode, children: readonly FlowNode[], point: Point): boolean {
  const size = frameSize(children);

  return point.x >= group.position.x && point.x <= group.position.x + size.width && point.y >= group.position.y && point.y <= group.position.y + size.height;
}

/** The ids of the pipelines whose name or id holds the query; null when the query is blank (nothing is dimmed). */
export function matchingPipelines(entries: readonly { id: string; name: string }[], query: string): Set<string> | null {
  const needle = query.trim().toLowerCase();

  if (needle === "") {
    return null;
  }

  return new Set(entries.filter((entry) => entry.name.toLowerCase().includes(needle) || entry.id.toLowerCase().includes(needle)).map((entry) => entry.id));
}

/** A saved draft: its group, nodes and edges take the flow's id in place of the draft's. */
export function renamePipeline(nodes: readonly CanvasNode[], edges: readonly FlowEdge[], from: string, to: string): { nodes: CanvasNode[]; edges: FlowEdge[] } {
  const rename = (id: string) => (id.startsWith(canvasPrefix(from)) ? canvasPrefix(to) + id.slice(canvasPrefix(from).length) : id);

  return {
    nodes: nodes.map((node) => renamedNode(node, from, to, rename)),
    edges: edges.map((edge) => (edge.id.startsWith(canvasPrefix(from)) ? { ...edge, id: rename(edge.id), source: rename(edge.source), target: rename(edge.target) } : edge)),
  };
}

function renamedNode(node: CanvasNode, from: string, to: string, rename: (id: string) => string): CanvasNode {
  if (isPipeline(node)) {
    return node.id === from ? { ...node, id: to, data: { ...node.data, pipelineId: to } } : node;
  }

  return node.parentId === from ? { ...node, id: rename(node.id), parentId: to } : node;
}

export function withoutPipeline(nodes: readonly CanvasNode[], edges: readonly FlowEdge[], pipelineId: string): { nodes: CanvasNode[]; edges: FlowEdge[] } {
  return { nodes: nodes.filter((node) => pipelineOf(node) !== pipelineId), edges: edges.filter((edge) => !edge.id.startsWith(canvasPrefix(pipelineId))) };
}

/** Whether the card is the entry of an orchestrated flow, which nothing calls: no connection may lead into it. */
export function isOrchestratedEntry(nodes: readonly CanvasNode[], nodeId: string): boolean {
  const node = nodes.find((candidate) => candidate.id === nodeId);

  if (!node || isPipeline(node) || node.data.entry !== true) {
    return false;
  }

  return savedKindOf(nodes, node.parentId ?? "") === "orchestrated";
}

/** A new edge between two nodes of one pipeline; null across pipelines, onto itself, into an orchestrated flow's entry or when the two are already joined. */
export function connectEdge(pipelineId: string, connection: Connection, nodes: readonly CanvasNode[], edges: readonly FlowEdge[]): FlowEdge | null {
  if (!connection.source || !connection.target || connection.source === connection.target || isOrchestratedEntry(nodes, connection.target)) {
    return null;
  }

  const ownNodeIds = new Set(childrenOf(nodes, pipelineId).map((node) => node.id));
  const joined = edgesOf(edges, pipelineId).some((edge) => edge.source === connection.source && edge.target === connection.target);

  if (!ownNodeIds.has(connection.source) || !ownNodeIds.has(connection.target) || joined) {
    return null;
  }

  return newEdge(pipelineId, connection.source, connection.target, "optional");
}

/** A drawn edge starts optional: the source's agent may create the target; the panel or the edge's label makes it required. Handles are left out, so an edge always runs from a card's right side to the next one's left. */
export function newEdge(pipelineId: string, source: string, target: string, kind: EdgeKind): FlowEdge {
  return { id: canvasId(pipelineId, newNodeId("e")), source, target, type: "flow", data: { kind }, markerEnd: { type: ARROW_CLOSED } };
}

/** A new card for `agent` in a pipeline: its first task kind, the default title template and one run. */
export function agentNode(pipelineId: string, agent: FlowAgent, position: Point): FlowNode {
  return {
    id: canvasId(pipelineId, newNodeId(agent.id)),
    type: "agent",
    parentId: pipelineId,
    extent: "parent",
    position,
    data: { agentId: agent.id, agentLabel: agent.label, handles: agent.handles, kind: agent.handles[0] ?? "", titleTemplate: DEFAULT_TITLE, runs: 1 },
  };
}

/** Where a new agent lands in its pipeline: the pointer's place, else the next spot in a row to the right of the first card. */
export function localPosition(group: PipelineNode, point: Point | null, count: number): Point {
  return point ? insideFrame({ x: point.x - group.position.x, y: point.y - group.position.y }) : { x: FIRST_NODE_SPOT.x + count * ROW_STEP, y: FIRST_NODE_SPOT.y };
}

/** The pipeline a click on the palette adds to: the one last worked in; null when there is none, and the click starts a new pipeline. */
export function targetPipeline(activeId: string | null, ids: readonly string[]): string | null {
  return activeId !== null && ids.includes(activeId) ? activeId : null;
}
