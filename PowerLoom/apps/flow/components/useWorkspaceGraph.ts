"use client";

import { useEdgesState, useNodesState, type Connection, type NodeChange } from "@xyflow/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { flowKindOf, type FlowKind } from "@powerloom/core/src/models/FlowKind";
import { confirmDialog, noticeDialog } from "@powerloom/ui";
import { deleteFlowServerAction, moveFlowServerAction, saveFlowServerAction } from "@/app/actions";
import { isTriggerUnsaved, NO_SETTINGS, scheduleProblemOf, sharedTriggerCount } from "@/lib/flowSettings";
import { withEdgeKindToggled } from "@/lib/edgeKind";
import { freeSpot } from "@/lib/nodePlacement";
import { withDerivedKinds } from "@/lib/orchestration";
import { grownFrames, LOAD_OVERLAP_TOLERANCE, resolveOverlaps } from "@/lib/overlaps";
import { offFrameEdge } from "@/lib/frameEdge";
import { newPipelinePosition } from "@/lib/pipelinePlacement";
import { saveRefusalOf } from "@/lib/problemLines";
import {
  agentNode,
  canvasPrefix,
  childrenOf,
  connectEdge,
  FIRST_NODE_SPOT,
  flattenPipelines,
  flowPositionOf,
  frameAfterSave,
  frameRects,
  isDirty,
  isOrchestratedEntry,
  isPipeline,
  localPosition,
  newPipeline,
  openPipelines,
  pipelineDefinition,
  pipelineOf,
  renamePipeline,
  revertPipeline,
  savedKindOf,
  snapshotOf,
  withoutPipeline,
} from "@/lib/workspace";
import type { CanvasNode } from "@/models/CanvasNode";
import type { FlowEdge } from "@/models/FlowDefinition";
import type { RunningExecution } from "@/models/RunningExecution";
import type { FlowAgent } from "@/models/FlowAgent";
import type { FlowSettings } from "@/models/FlowSettings";
import type { PipelineFrame } from "@/models/PipelineFrame";
import type { PipelineState } from "@/models/PipelineState";
import type { PipelineView } from "@/models/PipelineView";
import type { Point } from "@/models/Point";
import type { Size } from "@/models/Size";
import type { WorkspaceFlow } from "@/models/WorkspaceFlow";

type AgentLooks = ReadonlyMap<string, { label: string; handles: string[] }>;

export interface WorkspaceGraphOptions {
  flows: WorkspaceFlow[];
  agents: AgentLooks;
  /** The agents with Coordinator tools: a flow with a card of one is orchestrated and starts with it. */
  coordinators: ReadonlySet<string>;
  collapsed: ReadonlySet<string>;
  /** False until the viewer's collapsed pipelines are known: the frames' sizes, and so any overlap, depend on them. */
  ready: boolean;
  /** The execution that runs now, by flow id (read live from the page, not kept here). */
  running: ReadonlyMap<string, RunningExecution>;
  onRenamed(from: string, to: string): void;
  onRemoved(id: string): void;
}

// The workspace's canvas state: every pipeline's nodes and edges in one React Flow state, and what each pipeline keeps
// besides them (its name, what was last saved, the last answer). Save, delete and the group's move go through the actions.
export function useWorkspaceGraph({ flows, agents, coordinators, collapsed, ready, running, onRenamed, onRemoved }: WorkspaceGraphOptions) {
  const [initial] = useState(() => openWorkspace(flows, agents));
  const [nodes, setNodes, applyNodeChanges] = useNodesState<CanvasNode>(initial.nodes);
  const onNodesChange = (changes: NodeChange<CanvasNode>[]) => applyNodeChanges(changes.map(offFrameEdge));
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>(initial.edges);
  const [pipelines, setPipelines] = useState<Record<string, PipelineState>>(initial.pipelines);
  const drafts = useRef(0);

  // Each flow's kind and entry follow its cards (user decision 2026-11-28: no kind switch); unchanged nodes stay the same
  // array, so this settles after one pass.
  useEffect(() => setNodes((current) => withDerivedKinds(current, coordinators)), [nodes, coordinators, setNodes]);
  const lastSizes = useRef<Map<string, Size> | null>(null);

  const views = useMemo(
    () => new Map(Object.entries(pipelines).map(([id, state]) => [id, viewOf(id, state, sharedTriggerCount(state.settings.trigger, otherSettings(pipelines, id)), isDirty(state.saved, state.name, pipelineDefinition(id, nodes, edges, state.frame), state.settings), collapsed.has(id), childrenOf(nodes, id).length, running.get(id) ?? null, hasSelectedNode(nodes, id), flowKindOf({ kind: savedKindOf(nodes, id) }))])),
    [pipelines, nodes, edges, collapsed, running],
  );

  const patch = (id: string, changes: Partial<PipelineState>) => setPipelines((current) => (current[id] ? { ...current, [id]: { ...current[id], ...changes } } : current));
  const flowPositionById = (id: string): Point | undefined => {
    const group = nodes.find((node) => isPipeline(node) && node.id === id);

    return group ? flowPositionOf(group.position, pipelines[id].frame) : undefined;
  };

  const placeFrames = (moves: ReadonlyMap<string, Point>) => {
    setNodes((current) => current.map((node) => (isPipeline(node) && moves.has(node.id) ? { ...node, position: moves.get(node.id) ?? node.position } : node)));

    for (const [id, position] of moves) {
      if (pipelines[id]?.saved) {
        void persistPosition(id, flowPositionOf(position, pipelines[id].frame));
      }
    }
  };

  const persistPosition = async (id: string, position: Point) => {
    try {
      const outcome = await moveFlowServerAction(id, position);

      if (!outcome.ok) {
        void noticeDialog(`The new place was not saved: ${outcome.error}`);
      }
    } catch (error) {
      void noticeDialog(`The new place was not saved: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  // After a load, and whenever a frame grows (a node dragged out, an agent dropped, a pipeline expanded): the pipelines
  // below make room, and their new places are saved. The key changes only with a frame's size, so dragging a pipeline by
  // hand never triggers it.
  const rects = frameRects(nodes, collapsed);
  const sizeKey = rects.map((rect) => `${rect.id}:${rect.width}x${rect.height}`).join("|");

  useEffect(() => {
    if (!ready) {
      return;
    }

    const before = lastSizes.current;

    lastSizes.current = new Map(rects.map((rect) => [rect.id, { width: rect.width, height: rect.height }]));

    const moves = before ? resolveOverlaps(rects, grownFrames(before, rects)) : resolveOverlaps(rects, [], LOAD_OVERLAP_TOLERANCE);

    if (moves.size > 0) {
      placeFrames(moves);
    }
  }, [ready, sizeKey]);

  const drop = (id: string) => {
    setNodes((current) => withoutPipeline(current, [], id).nodes);
    setEdges((current) => withoutPipeline([], current, id).edges);
    setPipelines(({ [id]: _gone, ...rest }) => rest);
    onRemoved(id);
  };

  const adopt = (draftId: string, flowId: string, changes: Partial<PipelineState>) => {
    setNodes((current) => renamePipeline(current, [], draftId, flowId).nodes);
    setEdges((current) => renamePipeline([], current, draftId, flowId).edges);
    setPipelines(({ [draftId]: draft, ...rest }) => ({ ...rest, [flowId]: { ...draft, ...changes } }));
    onRenamed(draftId, flowId);
  };

  const save = async (id: string) => {
    const name = pipelines[id].name.trim();
    const isNew = pipelines[id].saved === null;

    if (name === "") {
      patch(id, { problems: ["Give the pipeline a name."] });

      return;
    }

    if (scheduleProblemOf(pipelines[id].settings) !== null) {
      return;
    }

    const definition = pipelineDefinition(id, nodes, edges, pipelines[id].frame);

    patch(id, { busy: true, problems: [] });

    const outcome = await saveFlowServerAction({ id: isNew ? null : id, name, definition, settings: pipelines[id].settings, position: isNew ? flowPositionById(id) : undefined });

    if (!outcome.ok) {
      showSaveRefusal(id, outcome.error);

      return;
    }

    const changes = { saved: snapshotOf(outcome.value.name, definition, pipelines[id].settings), version: outcome.value.version, savedAt: outcome.value.updatedAt, problems: [], busy: false, frame: frameAfterSave(pipelines[id].frame, id, nodes, definition) };

    if (isNew) {
      adopt(id, outcome.value.id, changes);
    } else {
      patch(id, changes);
    }
  };

  // A refusal that is one problem unrelated to the cards (a version conflict, a flow that still runs) is a notice; a list of validation
  // problems, and any problem about a loop, stays on the pipeline above its frame, with the cards named as they read.
  const showSaveRefusal = (id: string, error: string) => {
    const refusal = saveRefusalOf(error, cardWords(nodes, id));

    patch(id, { busy: false, problems: refusal.problems });

    if (refusal.notice !== null) {
      void noticeDialog(refusal.notice);
    }
  };

  const revert = async (id: string) => {
    const { saved, frame } = pipelines[id];

    if (saved === null) {
      return;
    }

    const isConfirmed = await confirmDialog({ message: `Discard the unsaved changes to "${saved.name}"?`, confirmLabel: "Discard", isDanger: true });

    if (!isConfirmed) {
      return;
    }

    const reverted = revertPipeline(nodes, edges, id, saved, frame, agents);

    setNodes(reverted.nodes);
    setEdges(reverted.edges);
    patch(id, { name: saved.name, settings: saved.settings, frame: reverted.frame, problems: [] });
  };

  const remove = async (id: string) => {
    const state = pipelines[id];

    if (state.saved === null) {
      await discard(id);

      return;
    }

    const isConfirmed = await confirmDialog({ message: `Delete flow "${state.saved.name}" and its finished executions?`, confirmLabel: "Delete", isDanger: true });

    if (!isConfirmed) {
      return;
    }

    patch(id, { busy: true, problems: [] });

    const outcome = await deleteFlowServerAction(id);

    if (outcome.ok) {
      drop(id);
    } else {
      patch(id, { busy: false });
      void noticeDialog(outcome.error);
    }
  };

  const discard = async (id: string) => {
    const untouched = pipelines[id].name.trim() === "" && childrenOf(nodes, id).length === 0;

    if (untouched || (await confirmDialog({ message: "Discard this pipeline? It was never saved.", confirmLabel: "Discard", isDanger: true }))) {
      drop(id);
    }
  };

  // A new unsaved pipeline: its frame at `point` (a drop on empty canvas), else below the others; `firstAgent` its first card.
  const addPipeline = (point: Point | null = null, firstAgent: FlowAgent | null = null): string => {
    drafts.current += 1;

    const id = `draft-${drafts.current}`;
    const opened = newPipeline(id, newPipelinePosition(nodes, collapsed, point));
    const children = firstAgent ? [agentNode(id, firstAgent, FIRST_NODE_SPOT)] : [];

    setNodes((current) => [...current, opened.group, ...children]);
    setPipelines((current) => ({ ...current, [id]: { name: "", settings: NO_SETTINGS, saved: null, version: null, savedAt: null, problems: [], busy: false, frame: opened.frame } }));

    return id;
  };

  const addAgent = (pipelineId: string, agent: FlowAgent, point: Point | null) => {
    const group = nodes.find((node) => isPipeline(node) && node.id === pipelineId);

    if (!group || !isPipeline(group)) {
      return;
    }

    const children = childrenOf(nodes, pipelineId);
    const node = agentNode(pipelineId, agent, freeSpot(localPosition(group, point, children.length), children.map((child) => child.position)));

    setNodes((current) => [...current, node]);
  };


  const connect = (connection: Connection) => {
    const source = nodes.find((node) => node.id === connection.source);
    const edge = source ? connectEdge(pipelineOf(source) ?? "", connection, nodes, edges) : null;

    if (edge) {
      setEdges((current) => [...current, edge]);
    }
  };

  const isValidConnection = (connection: Pick<Connection, "source" | "target">) => {
    const source = nodes.find((node) => node.id === connection.source);
    const target = nodes.find((node) => node.id === connection.target);

    return source !== undefined && target !== undefined && source.id !== target.id && pipelineOf(source) === pipelineOf(target) && !isOrchestratedEntry(nodes, target.id);
  };

  const toggleEdgeKind = (id: string) => setEdges((current) => withEdgeKindToggled(current, id, nodes));

  const moved = async (node: CanvasNode) => {
    const state = pipelines[node.id];

    if (!isPipeline(node) || !state || state.saved === null) {
      return;
    }

    await persistPosition(node.id, flowPositionOf(node.position, state.frame));
  };

  const actions = { rename: (id: string, name: string) => patch(id, { name }), setSettings: (id: string, changes: Partial<FlowSettings>) => setPipelines((current) => (current[id] ? { ...current, [id]: { ...current[id], settings: { ...current[id].settings, ...changes } } } : current)), save, revert, remove, addPipeline, addAgent, connect, isValidConnection, toggleEdgeKind, moved };

  return { nodes, edges, setNodes, setEdges, onNodesChange, onEdgesChange, views, actions };
}

function openWorkspace(flows: WorkspaceFlow[], agents: AgentLooks) {
  const opened = openPipelines(flows, agents);
  const { nodes, edges } = flattenPipelines(opened);
  const pipelines = Object.fromEntries(flows.map((flow, index): [string, PipelineState] => [flow.id, openedState(flow, pipelineDefinition(flow.id, nodes, edges, opened[index].frame), opened[index].frame)]));

  return { nodes, edges, pipelines };
}

// The baseline is the definition as the canvas writes it, so a flow saved by an older version (no `runs`, say) opens clean.
function openedState(flow: WorkspaceFlow, definition: ReturnType<typeof pipelineDefinition>, frame: PipelineFrame): PipelineState {
  return { name: flow.name, settings: flow.settings, saved: snapshotOf(flow.name, definition, flow.settings), version: flow.version, savedAt: flow.updatedAt, problems: [], busy: false, frame };
}

function viewOf(id: string, state: PipelineState, sharedTrigger: number, dirty: boolean, collapsed: boolean, agentCount: number, running: RunningExecution | null, selected: boolean, kind: FlowKind): PipelineView {
  return { id, name: state.name, settings: state.settings, kind, sharedTrigger, saved: state.saved !== null, dirty, scheduleProblem: scheduleProblemOf(state.settings), triggerUnsaved: isTriggerUnsaved(state.settings, state.saved?.settings ?? null), busy: state.busy, problems: state.problems, collapsed, agentCount, runningExecutionId: running?.id ?? null, running, selected };
}

// The other pipelines' saved settings: a flow that was never saved starts nothing yet.
function otherSettings(pipelines: Record<string, PipelineState>, id: string): (FlowSettings | null)[] {
  return Object.entries(pipelines).filter(([otherId]) => otherId !== id).map(([, state]) => state.saved?.settings ?? null);
}

// What each card of the pipeline says: its agent and the task kind it handles, under the id the saved definition gives the node.
function cardWords(nodes: readonly CanvasNode[], pipelineId: string): Map<string, string> {
  return new Map(childrenOf(nodes, pipelineId).map((node) => [node.id.slice(canvasPrefix(pipelineId).length), `${node.data.agentLabel} (${node.data.kind})`]));
}

function hasSelectedNode(nodes: readonly CanvasNode[], pipelineId: string): boolean {
  return childrenOf(nodes, pipelineId).some((node) => node.selected === true);
}
