"use client";

import { Background, Controls, MarkerType, MiniMap, ReactFlow, type DefaultEdgeOptions, type EdgeTypes, type NodeMouseHandler, type NodeTypes } from "@xyflow/react";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { executionCanvasOf } from "@/lib/executionsCanvas";
import type { ExecutionView } from "@/lib/views";
import { isPipeline } from "@/lib/workspace";
import type { ExecutionCanvasNode } from "@/models/ExecutionCanvasNode";
import type { FlowAgent } from "@/models/FlowAgent";
import type { FlowExecutionList } from "@/models/FlowExecutionList";
import { ExecutionAgentNode } from "./ExecutionAgentNode";
import { ExecutionFrame } from "./ExecutionFrame";
import { ExecutionsCanvasContext } from "./ExecutionsCanvasContext";
import { FlowEdgeView } from "./FlowEdgeView";
import { minimapLooks } from "./minimapLooks";
import { useShownExecutions } from "./useShownExecutions";

const nodeTypes: NodeTypes = { agent: ExecutionAgentNode, pipeline: ExecutionFrame };
const edgeTypes: EdgeTypes = { flow: FlowEdgeView };
// As on the Flows canvas: edges read from a saved flow carry no arrow of their own.
const defaultEdgeOptions: DefaultEdgeOptions = { markerEnd: { type: MarkerType.ArrowClosed } };

interface ExecutionsCanvasProps {
  /** Every flow that has run, the latest start first, with its executions newest first. */
  lists: FlowExecutionList[];
  /** Each flow's newest execution in full. */
  latest: ExecutionView[];
  agents: FlowAgent[];
  /** Every stored agent's id in the config's order: a card's colour is its agent's slot here. */
  agentOrder: string[];
  /** The flow `?flow=` named: the view opens on its frame. */
  focusFlowId: string | null;
}

// The Executions page: one read-only canvas in the Flows canvas' look, each flow a frame on its newest execution, with a
// pager to older ones. A card opens its step's task; the execution id opens the execution page.
export function ExecutionsCanvas({ lists, latest, agents, agentOrder, focusFlowId }: ExecutionsCanvasProps) {
  const router = useRouter();
  const { frames, show } = useShownExecutions(lists, latest);
  const graph = useMemo(() => executionCanvasOf(frames, agents), [frames, agents]);
  const minimap = useMemo(() => minimapLooks(agentOrder), [agentOrder]);
  const context = useMemo(() => ({ frames: new Map(frames.map((frame) => [frame.list.flowId, frame])), agents, agentOrder, show }), [frames, agents, agentOrder, show]);
  // A new object on every render would replace the options of a fitView call still queued in React Flow's store.
  const initialFit = useMemo(() => ({ padding: focusFlowId ? 0.2 : 0.15, maxZoom: 1, nodes: focusFlowId ? [{ id: focusFlowId }] : undefined }), [focusFlowId]);

  const openTask: NodeMouseHandler<ExecutionCanvasNode> = (_event, node) => {
    if (isPipeline(node) || node.data.taskUrl === null) {
      return;
    }

    router.push(node.data.taskUrl);
  };

  if (lists.length === 0) {
    return (
      <div className="workspace executions-canvas">
        <div className="workspace-empty">No executions yet</div>
      </div>
    );
  }

  return (
    <ExecutionsCanvasContext.Provider value={context}>
      <div className="workspace executions-canvas">
        <ReactFlow<ExecutionCanvasNode>
          nodes={graph.nodes}
          edges={graph.edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          defaultEdgeOptions={defaultEdgeOptions}
          onNodeClick={openTask}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          edgesFocusable={false}
          minZoom={0.1}
          fitView
          fitViewOptions={initialFit}
          proOptions={{ hideAttribution: false }}
        >
          <Background gap={24} />
          <Controls orientation="horizontal" showInteractive={false} />
          <MiniMap<ExecutionCanvasNode> pannable zoomable nodeColor={minimap.nodeColor} nodeStrokeColor={minimap.nodeStrokeColor} nodeStrokeWidth={1} nodeBorderRadius={4} />
        </ReactFlow>
      </div>
    </ExecutionsCanvasContext.Provider>
  );
}
