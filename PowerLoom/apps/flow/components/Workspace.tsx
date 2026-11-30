"use client";

import { Background, ConnectionMode, Controls, MarkerType, MiniMap, ReactFlow, ReactFlowProvider, useReactFlow, type DefaultEdgeOptions, type EdgeTypes, type NodeTypes } from "@xyflow/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from "react";
import type { VaultIntegrations } from "@powerloom/core/src/models/VaultIntegrations";
import { confirmDialog } from "@powerloom/ui";
import type { AgentPalette } from "@/lib/agents";
import { isEdgeToggleKey, isPlainClick, withEdgeLabels } from "@/lib/edgeKind";
import { dimmedChips, workspaceLoops } from "@/lib/loopChips";
import { withLoopMaxKept } from "@/lib/loopMaxKept";
import { matchingPipelines, pipelineAt, pipelineOf, targetPipeline, withFrames } from "@/lib/workspace";
import type { CanvasNode } from "@/models/CanvasNode";
import type { FlowEdge } from "@/models/FlowDefinition";
import type { FlowAgent } from "@/models/FlowAgent";
import type { MailboxChoice } from "@/models/MailboxChoice";
import type { PipelineActions } from "@/models/PipelineActions";
import type { Point } from "@/models/Point";
import type { PopoverAnchor } from "@/models/PopoverAnchor";
import type { WorkspaceFlow } from "@/models/WorkspaceFlow";
import { AgentNode } from "./AgentNode";
import { FlowEdgeView } from "./FlowEdgeView";
import { barBottomPx, fitPadding } from "@/lib/fitPadding";
import { firstFitOptions } from "@/lib/firstFit";
import { focusPipelineName } from "./focusPipelineName";
import { LoopChips } from "./LoopChips";
import { minimapLooks } from "./minimapLooks";
import { DRAG_TYPE, Palette } from "./Palette";
import { PipelineContext } from "./PipelineContext";
import { PipelineGroup } from "./PipelineGroup";
import { PipelineSearch } from "./PipelineSearch";
import { RunPopover } from "./RunPopover";
import { useLeaveWarning } from "./useLeaveWarning";
import { useWorkspaceGraph } from "./useWorkspaceGraph";
import { useWorkspacePrefs } from "./useWorkspacePrefs";

const nodeTypes: NodeTypes = { agent: AgentNode, pipeline: PipelineGroup };
const edgeTypes: EdgeTypes = { flow: FlowEdgeView };
// Edges read from a saved flow carry no arrow of their own; the direction says who calls whom.
const defaultEdgeOptions: DefaultEdgeOptions = { markerEnd: { type: MarkerType.ArrowClosed } };

const SEARCH_FIT_DELAY_MS = 250;
const RUNNING_REFRESH_MS = 5000;

interface WorkspaceProps {
  flows: WorkspaceFlow[];
  palette: AgentPalette;
  /** Each palette agent's page in Management, by agent id. */
  agentUrls: Readonly<Record<string, string>>;
  /** The vault's connected mailboxes: the New mail filter picks one; null when they could not be read. */
  mailboxes: readonly MailboxChoice[] | null;
  /** Which outside systems the vault has, for the trigger menu. */
  integrations: VaultIntegrations;
  /** The zone the vault's schedules are read in (its Work hours zone). */
  scheduleZone: string;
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

// One canvas with every pipeline of the vault, each edited in place and saved on its own. The palette floats on the left:
// a drop lands in the pipeline under the pointer, or starts a new one on empty canvas. The search dims the other pipelines
// and fits the view to the matches.
function WorkspaceCanvas({ flows, palette, agentUrls, mailboxes, integrations, scheduleZone, vault, focusFlowId }: WorkspaceProps) {
  const router = useRouter();
  const { screenToFlowPosition, fitView } = useReactFlow();
  const prefs = useWorkspacePrefs(vault);
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [runFor, setRunFor] = useState<string | null>(null);
  const [runAnchor, setRunAnchor] = useState<PopoverAnchor>({ top: 0, left: 0 });
  const [reveal, setReveal] = useState<string | null>(null);

  const agents = useMemo(() => new Map(palette.agents.map((agent) => [agent.id, { label: agent.label, handles: agent.handles }])), [palette.agents]);
  const coordinators = useMemo(() => new Set(palette.agents.filter((agent) => agent.coordinator).map((agent) => agent.id)), [palette.agents]);
  const pausedAgents = useMemo(() => new Set(palette.agents.filter((agent) => !agent.enabled).map((agent) => agent.id)), [palette.agents]);
  const running = useMemo(() => new Map(flows.flatMap((flow) => (flow.running ? [[flow.id, flow.running] as const] : []))), [flows]);
  const graph = useWorkspaceGraph({
    flows,
    agents,
    coordinators,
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
  const minimap = useMemo(() => minimapLooks(palette.colors), [palette.colors]);
  const loops = useMemo(() => workspaceLoops(graph.nodes, graph.edges, prefs.collapsed), [graph.nodes, graph.edges, prefs.collapsed]);
  const loopChips = useMemo(() => dimmedChips(loops.chips, dimmed), [loops.chips, dimmed]);
  const drawnEdges = useMemo(() => withEdgeLabels(graph.edges, graph.nodes), [graph.edges, graph.nodes]);
  const loopMaxima = useRef(new Map<string, number>());

  useLeaveWarning(dirtyCount > 0);

  // A loop's maximum follows its loop: a call drawn again keeps it, a call that closes no loop gives it up.
  useEffect(() => {
    const kept = withLoopMaxKept(graph.edges, loops.closingEdgeIds, loopMaxima.current);

    if (kept !== graph.edges) {
      graph.setEdges([...kept]);
    }
  }, [loops.closingEdgeIds, graph.edges]);

  useEffect(() => {
    if (running.size === 0) {
      return undefined;
    }

    const timer = setInterval(() => router.refresh(), RUNNING_REFRESH_MS);

    return () => clearInterval(timer);
  }, [running.size, router]);

  useEffect(() => {
    if (reveal !== null) {
      void fitView({ nodes: [{ id: reveal }], padding: fitPadding(0.3, barBottomPx()), maxZoom: 1, duration: 300 });
      setReveal(null);
    }
  }, [reveal]);

  useEffect(() => {
    if (matching === null || matching.size === 0) {
      return undefined;
    }

    const timer = setTimeout(() => void fitView({ nodes: [...matching].map((id) => ({ id })), padding: fitPadding(0.2, barBottomPx()), maxZoom: 1, duration: 300 }), SEARCH_FIT_DELAY_MS);

    return () => clearTimeout(timer);
  }, [query]);

  const runPipeline = async (id: string, anchor: PopoverAnchor) => {
    const othersDirty = views.some((view) => view.id !== id && view.dirty);

    if (othersDirty && !(await confirmDialog({ message: "Other pipelines have unsaved changes. A run opens its execution page and loses them. Run anyway?", confirmLabel: "Run anyway", isDanger: true }))) {
      return;
    }

    setRunAnchor(anchor);
    setRunFor(id);
  };

  const headerActions: PipelineActions = {
    rename: graph.actions.rename,
    setSettings: graph.actions.setSettings,
    save: graph.actions.save,
    revert: graph.actions.revert,
    run: runPipeline,
    toggleCollapsed: prefs.toggleCollapsed,
    remove: graph.actions.remove,
    focus: setActiveId,
  };

  // Dropped on empty canvas the frame sits at the drop point; started from the palette it goes below the others and the
  // view moves to it.
  const startPipeline = (agent: FlowAgent, point: Point | null) => {
    const id = graph.actions.addPipeline(point, agent);

    setActiveId(id);
    requestAnimationFrame(() => focusPipelineName(id));

    if (point === null) {
      setReveal(id);
    }
  };

  const addToActive = (agent: FlowAgent) => {
    const target = targetPipeline(activeId, views.map((view) => view.id));

    if (target === null) {
      startPipeline(agent, null);

      return;
    }

    graph.actions.addAgent(target, agent, null);
  };

  const onDragOver = (event: DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();

    const agent = palette.agents.find((candidate) => candidate.id === event.dataTransfer.getData(DRAG_TYPE));

    if (!agent) {
      return;
    }

    const point = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const target = pipelineAt(graph.nodes, point, prefs.collapsed);

    if (target === null) {
      startPipeline(agent, point);

      return;
    }

    setActiveId(target);
    graph.actions.addAgent(target, agent, point);
  };

  // A click on a connection also selects it (React Flow does that); Enter and Space on the focused line do the same pair.
  const onEdgeClick = (event: MouseEvent, edge: FlowEdge) => {
    if (isPlainClick(event)) {
      graph.actions.toggleEdgeKind(edge.id);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const id = isEdgeToggleKey(event.key) && !event.repeat ? focusedEdgeId(event.target) : null;

    if (id !== null) {
      event.preventDefault();
      graph.actions.toggleEdgeKind(id);
    }
  };

  const startsFitted = prefs.viewport === null || focusFlowId !== null;
  // A new object on every render would replace the options of a fitView call still queued in React Flow's store.
  // The first fit leaves the top bar's height free (the bar is measured before the workspace is ready) and shows the
  // top-left flows at a readable zoom (lib/firstFit); the nodes at the time of the first fit are all it needs.
  const initialFit = useMemo(() => (prefs.ready ? firstFitOptions(drawn, focusFlowId) : undefined), [focusFlowId, prefs.ready]);

  return (
    <PipelineContext.Provider value={{ views: graph.views, actions: headerActions, agentColors: palette.colors, pausedAgents, mailboxes, integrations, scheduleZone }}>
      <div className="workspace">
        {prefs.ready && (
          <ReactFlow
            nodes={drawn}
            edges={drawnEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            defaultEdgeOptions={defaultEdgeOptions}
            connectionMode={ConnectionMode.Loose}
            onNodesChange={graph.onNodesChange}
            onEdgesChange={graph.onEdgesChange}
            onConnect={graph.actions.connect}
            onEdgeClick={onEdgeClick}
            onKeyDown={onKeyDown}
            isValidConnection={graph.actions.isValidConnection}
            onNodeClick={(_event, node) => setActiveId(pipelineOf(node as CanvasNode))}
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
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={24} />
            <LoopChips chips={loopChips} />
            <Controls orientation="horizontal" />
            <MiniMap<CanvasNode> pannable zoomable nodeColor={minimap.nodeColor} nodeStrokeColor={minimap.nodeStrokeColor} nodeStrokeWidth={1} nodeBorderRadius={4} />
          </ReactFlow>
        )}
        {prefs.ready && (
          <div className="workspace-overlay">
            <Palette agents={palette.agents} agentUrls={agentUrls} error={palette.error} folded={prefs.paletteFolded} onToggleFold={prefs.togglePaletteFolded} onAdd={addToActive} />
            <PipelineSearch query={query} onQueryChange={setQuery} found={matching?.size ?? null} total={views.length} />
          </div>
        )}
        {prefs.ready && views.length === 0 && <div className="workspace-empty">Drag an agent here to start a pipeline</div>}
        {runFor && graph.views.has(runFor) && <RunPopover flowId={runFor} anchor={runAnchor} onClose={() => setRunFor(null)} />}
      </div>
    </PipelineContext.Provider>
  );
}

// The id of the connection the key was pressed on, or null for a key pressed anywhere else (the × inside a selected connection's controls is not on the line).
function focusedEdgeId(target: EventTarget): string | null {
  return target instanceof Element ? (target.closest(".react-flow__edge")?.getAttribute("data-id") ?? null) : null;
}
