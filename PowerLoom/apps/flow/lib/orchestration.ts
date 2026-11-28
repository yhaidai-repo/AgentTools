import type { Node } from "@xyflow/react";
import { flowKindOf, type FlowKind } from "@powerloom/core/src/models/FlowKind";
import type { CanvasNode } from "@/models/CanvasNode";
import type { DerivedKind } from "@/models/DerivedKind";
import type { EdgeRole } from "@/models/EdgeRole";
import type { FlowNode } from "@/models/FlowDefinition";
import type { PipelineNode } from "@/models/PipelineNode";
import { childrenOf, isPipeline } from "./workspace";

// The canvas side of an orchestrated flow: its kind (kept on the pipeline's group), its one entry card and what each
// connection means. Pure, so it is tested without the canvas.

/** A flow's kind and entry as its cards say them (user decision 2026-11-28: no kind switch, the Coordinator is an agent):
 *  a card whose agent has Coordinator tools makes the flow orchestrated and is its entry, the first such card when there
 *  are several; a flow without one is fixed and has no entry. */
export function derivedKindOf(cards: readonly FlowNode[], coordinators: ReadonlySet<string>): DerivedKind {
  const entry = cards.find((card) => coordinators.has(card.data.agentId));

  return entry ? { kind: "orchestrated", entryId: entry.id } : { kind: "fixed", entryId: null };
}

/** Every pipeline set to the kind and entry its cards say; the same array when all of them already are. */
export function withDerivedKinds(nodes: CanvasNode[], coordinators: ReadonlySet<string>): CanvasNode[] {
  return nodes.filter(isPipeline).reduce((current, group) => withDerivedKind(current, group.id, coordinators), nodes);
}

function withDerivedKind(nodes: CanvasNode[], pipelineId: string, coordinators: ReadonlySet<string>): CanvasNode[] {
  const derived = derivedKindOf(childrenOf(nodes, pipelineId), coordinators);

  if (isAlreadyDerived(nodes, pipelineId, derived)) {
    return nodes;
  }

  return withEntry(withKind(nodes, pipelineId, derived.kind), pipelineId, derived.entryId);
}

function isAlreadyDerived(nodes: readonly CanvasNode[], pipelineId: string, derived: DerivedKind): boolean {
  const group = nodes.find((node): node is PipelineNode => isPipeline(node) && node.id === pipelineId);
  const entries = childrenOf(nodes, pipelineId).filter((card) => card.data.entry === true).map((card) => card.id);
  const expectedEntries = derived.entryId === null ? [] : [derived.entryId];

  return group !== undefined && flowKindOf(group.data) === derived.kind && entries.join("|") === expectedEntries.join("|");
}

/** The pipeline switched to `kind`; the nodes are the same objects when it already is of that kind. */
export function withKind(nodes: readonly CanvasNode[], pipelineId: string, kind: FlowKind): CanvasNode[] {
  return nodes.map((node) => (isPipeline(node) && node.id === pipelineId && flowKindOf(node.data) !== kind ? ofKind(node, kind) : node));
}

// A fixed flow is saved without a kind, as every flow saved before kinds.
function ofKind(group: PipelineNode, kind: FlowKind): PipelineNode {
  const { pipelineId } = group.data;

  return { ...group, data: kind === "fixed" ? { pipelineId } : { pipelineId, kind } };
}

/** The pipeline with the card `nodeId` as its one entry (none when null); every other card of it gives the mark up. */
export function withEntry(nodes: readonly CanvasNode[], pipelineId: string, nodeId: string | null): CanvasNode[] {
  return nodes.map((node) => (isPipeline(node) || node.parentId !== pipelineId ? node : markedAs(node, node.id === nodeId)));
}

function markedAs(node: FlowNode, isEntry: boolean): FlowNode {
  if (isEntry) {
    return { ...node, data: { ...node.data, entry: true } };
  }

  if (node.data.entry === undefined) {
    return node;
  }

  const { entry: _former, ...data } = node.data;

  return { ...node, data };
}

/** What a connection out of the card `sourceId` means; `nodes` are the canvas's by id (React Flow's own lookup will do). */
export function edgeRole(sourceId: string, nodes: ReadonlyMap<string, Node>): EdgeRole {
  const source = nodes.get(sourceId);
  const group = nodes.get(source?.parentId ?? "");

  if (group?.data.kind !== "orchestrated") {
    return "order";
  }

  return source?.data.entry === true ? "call" : "idle";
}

export function nodesById(nodes: readonly CanvasNode[]): Map<string, CanvasNode> {
  return new Map(nodes.map((node) => [node.id, node]));
}
