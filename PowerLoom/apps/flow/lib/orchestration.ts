import type { Node } from "@xyflow/react";
import { flowKindOf, type FlowKind } from "@powerloom/core/src/models/FlowKind";
import type { CanvasNode } from "@/models/CanvasNode";
import type { EdgeRole } from "@/models/EdgeRole";
import type { FlowNode } from "@/models/FlowDefinition";
import type { PipelineNode } from "@/models/PipelineNode";
import { isPipeline } from "./workspace";

// The canvas side of an orchestrated flow: its kind (kept on the pipeline's group), its one entry card and what each
// connection means. Pure, so it is tested without the canvas.

export const KIND_LABELS: Record<FlowKind, string> = { fixed: "Fixed", orchestrated: "Orchestrated" };

/** The pipeline switched to `kind`; the nodes are the same objects when it already is of that kind. */
export function withKind(nodes: readonly CanvasNode[], pipelineId: string, kind: FlowKind): CanvasNode[] {
  return nodes.map((node) => (isPipeline(node) && node.id === pipelineId && flowKindOf(node.data) !== kind ? ofKind(node, kind) : node));
}

// A fixed flow is saved without a kind, as every flow saved before kinds.
function ofKind(group: PipelineNode, kind: FlowKind): PipelineNode {
  const { pipelineId } = group.data;

  return { ...group, data: kind === "fixed" ? { pipelineId } : { pipelineId, kind } };
}

/** The pipeline with the card `nodeId` as its one entry; every other card of it gives the mark up. */
export function withEntry(nodes: readonly CanvasNode[], pipelineId: string, nodeId: string): CanvasNode[] {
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
