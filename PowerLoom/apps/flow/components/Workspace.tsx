"use client";

import { Background, Controls, MiniMap, ReactFlow, ReactFlowProvider, useReactFlow, type EdgeTypes, type NodeTypes } from "@xyflow/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type DragEvent } from "react";
import type { AgentPalette } from "@/lib/agents";
import { matchingPipelines, pipelineAt, pipelineOf, targetPipeline, withFrames } from "@/lib/workspace";
import type { CanvasNode } from "@/models/CanvasNode";
import type { FlowAgent } from "@/models/FlowAgent";
import type { PipelineActions } from "@/models/PipelineActions";
import type { WorkspaceFlow } from "@/models/WorkspaceFlow";
import { AgentNode } from "./AgentNode";
import { FlowEdgeView } from "./FlowEdgeView";
import { FlowSchedulesPanel } from "./FlowSchedulesPanel";
import { DRAG_TYPE, Palette } from "./Palette";
import { PipelineContext } from "./PipelineContext";
import { PipelineGroup } from "./PipelineGroup";
import { RunDialog } from "./RunDialog";
import { TriggerNode } from "./TriggerNode";
import { useLeaveWarning } from "./useLeaveWarning";
import { useWorkspaceGraph } from "./useWorkspaceGraph";
import { useWorkspacePrefs } from "./useWorkspacePrefs";

const nodeTypes: NodeTypes = { agent: AgentNode, trigger: TriggerNode, pipeline: PipelineGroup };
const edgeTypes: EdgeTypes = { flow: FlowEdgeView };

const SEARCH_FIT_DELAY_MS = 250;
const RUNNING_REFRESH_MS = 5000;

interface WorkspaceProps {
  flows: WorkspaceFlow[];
  palette: AgentPalette;
  vault: string;
  /** The flow `?flow=` named: the view opens on its group. */
  focusFlowId: string | null;
}

export function Workspace(props: WorkspaceProps) {
  return (
    <ReactFlowProvider>
      <WorkspaceCanvas {...props} />
    </ReactFlowProvider>
  );
}

// One canvas with every pipeline of the vault, each edited in place and saved on its own. The palette stays on the left:
// a drop lands in the pipeline under the pointer. The search dims the other pipelines and fits the view to the matches.
function WorkspaceCanvas({ flows, palette, vault, focusFlowId }: WorkspaceProps) {
  const router = useRouter();
  const { screenToFlowPosition, fitView } = useReactFlow();
  const prefs = useWorkspacePrefs(vault);
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [runFor, setRunFor] = useState<string | null>(null);
  const [schedulesFor, setSchedulesFor] = useState<string | null>(null);
  const [reveal, setReveal] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const agents = useMemo(() => new Map(palette.agents.map((agent) => [agent.id, { label: agent.label, handles: agent.handles }])), [palette.agents]);
  const running = useMemo(() => new Map(flows.flatMap((flow) => (flow.runningExecutionId ? [[flow.id, flow.runningExecutionId] as const] : []))), [flows]);
  const graph = useWorkspaceGraph({
    flows,
    agents,
    collapsed: prefs.collapsed,
    ready: prefs.ready,
    running,
    onRenamed: (from, to) => {
      prefs.renameCollapsed(from, to);
      setActiveId((current) => (current === from ? to : current));
    },
    onRemoved: (id) => {
      prefs.forget(id);
      setActiveId((current) => (current === id ? null : current));
    },
  });

  const views = useMemo(() => [...graph.views.values()], [graph.views]);
  const dirtyCount = views.filter((view) => view.dirty).length;
  const matching = useMemo(() => matchingPipelines(views, query), [views, query]);
  const dimmed = useMemo(() => new Set(matching ? views.filter((view) => !matching.has(view.id)).map((view) => view.id) : []), [matching, views]);
  const drawn = useMemo(() => withFrames(graph.nodes, { collapsed: prefs.collapsed, dimmed }), [graph.nodes, prefs.collapsed, dimmed]);

  useLeaveWarning(dirtyCount > 0);

  useEffect(() => {
    if (running.size === 0) {
      return undefined;
    }

    const timer = setInterval(() => router.refresh(), RUNNING_REFRESH_MS);

    return () => clearInterval(timer);
  }, [running.size, router]);

  useEffect(() => {
    if (reveal !== null) {
      void fitView({ nodes: [{ id: reveal }], padding: 0.3, maxZoom: 1, duration: 300 });
      setReveal(null);
    }
  }, [reveal]);

  useEffect(() => {
    if (matching === null || matching.size === 0) {
      return undefined;
    }

    const timer = setTimeout(() => void fitView({ nodes: [...matching].map((id) => ({ id })), padding: 0.2, maxZoom: 1, duration: 300 }), SEARCH_FIT_DELAY_MS);

    return () => clearTimeout(timer);
  }, [query]);

  const runPipeline = (id: string) => {
    const othersDirty = views.some((view) => view.id !== id && view.dirty);

    if (!othersDirty || window.confirm("Other pipelines have unsaved changes. A run opens its execution page and loses them. Run anyway?")) {
      setRunFor(id);
    }
  };

  const headerActions: PipelineActions = {
    rename: graph.actions.rename,
    setApproval: graph.actions.setApproval,
    save: graph.actions.save,
    run: runPipeline,
    openSchedules: setSchedulesFor,
    toggleCollapsed: prefs.toggleCollapsed,
    remove: graph.actions.remove,
    focus: setActiveId,
  };

  const addPipeline = () => {
    const id = graph.actions.addPipeline();

    setActiveId(id);
    setReveal(id);
  };

  const addToActive = (agent: FlowAgent) => {
    const target = targetPipeline(activeId, views.map((view) => view.id));

    if (target === null) {
      setNotice("Click a pipeline first, or drag the agent into one.");

      return;
    }

    setNotice(null);
    graph.actions.addAgent(target, agent, null);
  };

  const onDragOver = (event: DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();

    const agent = palette.agents.find((candidate) => candidate.id === event.dataTransfer.getData(DRAG_TYPE));
    const point = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const target = pipelineAt(graph.nodes, point, prefs.collapsed);

    if (agent && target) {
      setActiveId(target);
      graph.actions.addAgent(target, agent, point);
    }
  };

  const onNodeClick = (node: CanvasNode) => {
    setActiveId(pipelineOf(node));

    if (node.type === "trigger" && node.parentId) {
      setSchedulesFor(node.parentId);
    }
  };

  const runView = runFor ? graph.views.get(runFor) : undefined;
  const schedulesView = schedulesFor ? graph.views.get(schedulesFor) : undefined;
  const startsFitted = prefs.viewport === null || focusFlowId !== null;
  // A new object on every render would replace the options of a fitView call still queued in React Flow's store.
  const initialFit = useMemo(() => ({ padding: 0.2, maxZoom: 1, nodes: focusFlowId ? [{ id: focusFlowId }] : undefined }), [focusFlowId]);

  return (
    <PipelineContext.Provider value={{ views: graph.views, actions: headerActions }}>
      <div className="workspace">
        <div className="workspace-bar">
          <button type="button" onClick={addPipeline}>New pipeline</button>
          <input type="search" className="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search pipelines by name" aria-label="Search pipelines by name" />
          <span className="state">{countText(views.length, matching)}</span>
          <span className="spacer" />
          {notice && <span className="state dirty">{notice}</span>}
          {dirtyCount > 0 && <span className="state dirty">{dirtyCount} pipeline{dirtyCount === 1 ? "" : "s"} with unsaved changes</span>}
        </div>
        <div className="editor-body">
          <Palette agents={palette.agents} source={palette.source} error={palette.error} onAdd={addToActive} />
          <div className="canvas">
            {prefs.ready && (
              <ReactFlow
                nodes={drawn}
                edges={graph.edges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                onNodesChange={graph.onNodesChange}
                onEdgesChange={graph.onEdgesChange}
                onConnect={graph.actions.connect}
                isValidConnection={graph.actions.isValidConnection}
                onNodeClick={(_event, node) => onNodeClick(node as CanvasNode)}
                onNodeDragStart={(_event, node) => setActiveId(pipelineOf(node as CanvasNode))}
                onNodeDragStop={(_event, node) => void graph.actions.moved(node as CanvasNode)}
                onMoveEnd={(_event, viewport) => prefs.saveViewport(viewport)}
                onDragOver={onDragOver}
                onDrop={onDrop}
                deleteKeyCode={["Backspace", "Delete"]}
                minZoom={0.1}
                defaultViewport={prefs.viewport ?? undefined}
                fitView={startsFitted}
                fitViewOptions={initialFit}
                proOptions={{ hideAttribution: false }}
              >
                <Background gap={24} />
                <Controls />
                <MiniMap pannable zoomable />
              </ReactFlow>
            )}
            {prefs.ready && views.length === 0 && <div className="workspace-empty">No pipelines in this vault yet. New pipeline adds one with its trigger node.</div>}
          </div>
        </div>
        {schedulesFor && schedulesView && <FlowSchedulesPanel flowId={schedulesView.saved ? schedulesFor : null} onClose={() => setSchedulesFor(null)} />}
        {runFor && runView && <RunDialog flowId={runFor} flowName={runView.name} onClose={() => setRunFor(null)} />}
      </div>
    </PipelineContext.Provider>
  );
}

function countText(total: number, matching: ReadonlySet<string> | null): string {
  const pipelines = `${total} pipeline${total === 1 ? "" : "s"}`;

  return matching ? `${matching.size} of ${pipelines}` : pipelines;
}
