import type { CardTone } from "@/models/CardTone";
import type { ExecutionCanvasNode } from "@/models/ExecutionCanvasNode";
import type { ExecutionCardNode } from "@/models/ExecutionCardNode";
import type { ExecutionFrameView } from "@/models/ExecutionFrameView";
import type { FlowAgent } from "@/models/FlowAgent";
import type { FlowEdge, FlowNode } from "@/models/FlowDefinition";
import type { OpenedExecutionFrame } from "@/models/OpenedExecutionFrame";
import type { PipelineNode } from "@/models/PipelineNode";
import type { Point } from "@/models/Point";
import type { Size } from "@/models/Size";
import { stepTone } from "./stepLooks";
import type { ExecutionView } from "./views";
import { canvasPrefix, FIRST_NODE_SPOT, frameSize, openPipeline, placePipelines } from "./workspace";

// The Executions canvas: each flow a frame, drawn from its shown execution's own definition (so an old run draws as it
// ran), stacked in the order given (the page's query puts the latest start first). Positions are not saved. The frames
// and cards are the Flows canvas' own (lib/workspace), the cards tinted by their steps.

/** The room at the top of a frame for its progress line; the cards sit below it. */
export const STATION_ROOM = 92;
/** The least width one station of the progress line needs. */
const STATION_WIDTH = 120;
const ORIGIN: Point = { x: 0, y: 0 };

export function executionCanvasOf(frames: readonly Pick<ExecutionFrameView, "list" | "view">[], agents: readonly FlowAgent[]): { nodes: ExecutionCanvasNode[]; edges: FlowEdge[] } {
  const looks = new Map(agents.map((agent) => [agent.id, { label: agent.label, handles: agent.handles }]));
  const opened = frames.map((frame) => openedFrame(frame.list.flowId, frame.view, looks));
  const placed = placePipelines(opened.map((frame) => ({ id: frame.group.id, position: null, height: frame.size.height })));

  return {
    nodes: opened.flatMap((frame) => [placedGroup(frame, placed.get(frame.group.id) ?? ORIGIN), ...frame.cards]),
    edges: opened.flatMap((frame) => frame.edges),
  };
}

function openedFrame(flowId: string, view: ExecutionView, looks: ReadonlyMap<string, { label: string; handles: string[] }>): OpenedExecutionFrame {
  const pipeline = openPipeline({ id: flowId, name: view.flowName, definition: view.definition, position: null }, ORIGIN, looks);
  const cards = pipeline.children.map((child) => cardOf(child, flowId, view));

  return { group: pipeline.group, cards, edges: pipeline.edges, size: frameSizeOf(cards, view.definition.nodes.length) };
}

function cardOf(child: FlowNode, flowId: string, view: ExecutionView): ExecutionCardNode {
  const nodeId = child.id.slice(canvasPrefix(flowId).length);
  const step = view.steps.find((candidate) => candidate.nodeId === nodeId);
  const position = { x: child.position.x, y: child.position.y + STATION_ROOM };

  return { ...child, position, draggable: false, selectable: false, connectable: false, data: { ...child.data, tone: cardTone(step?.status, view.status), runCount: runCountOf(view, nodeId), taskUrl: step?.taskUrl ?? null } };
}

/** A card's tint: its step's tone; a cancelled step of an execution that was not cancelled failed it, as on the progress line. */
export function cardTone(stepStatus: string | undefined, executionStatus: ExecutionView["status"]): CardTone {
  if (stepStatus === undefined) {
    return "pending";
  }

  const tone = stepTone(stepStatus);

  return tone === "cancelled" && executionStatus !== "cancelled" ? "failed" : tone;
}

function runCountOf(view: ExecutionView, nodeId: string): number {
  return view.runs.filter((run) => run.nodeId === nodeId).length;
}

/** The frame hugs its cards, as on the Flows canvas, and is wide enough for its progress line. */
function frameSizeOf(cards: readonly ExecutionCardNode[], stationCount: number): Size {
  const size = frameSize(cards);

  return { width: Math.max(size.width, stationCount * STATION_WIDTH + 2 * FIRST_NODE_SPOT.x), height: size.height };
}

function placedGroup(frame: OpenedExecutionFrame, position: Point): PipelineNode {
  const { width, height } = frame.size;

  return { ...frame.group, position, width, height, draggable: false, style: { width, height } };
}
