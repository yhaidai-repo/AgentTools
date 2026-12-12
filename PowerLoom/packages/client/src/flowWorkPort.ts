import { FLOW_TRIGGERS, type Flow, type FlowAgentNode, type FlowEdge, type FlowExecution, type FlowKind, type FlowTarget, type FlowWorkPort } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";
import type { components } from "./schema";
import { powerloomFailure } from "./powerloomFailure";

// The Flow app's writes over PowerLoom's API (PowerLoom Flow phase 1; the execution's steps since phase 2).
export function flowWorkPort(powerloom: PowerLoomClient): FlowWorkPort {
  return {
    async saveFlow(input) {
      const { data, error, response } = await powerloom.PUT("/api/flows", { body: { id: input.id, vault: input.vault, name: input.name, definition: definitionBody(input.definition), trigger: input.trigger ?? null, approval: input.approval ?? null, triggerFilter: input.triggerFilter ?? null, schedule: input.schedule ?? null } });

      return data ? { ok: true, value: flowOf(data) } : powerloomFailure(error, response);
    },
    async deleteFlow(id, vault) {
      const { data, error, response } = await powerloom.DELETE("/api/flows/{id}", { params: { path: { id }, query: { vault } } });

      return data ? { ok: true, value: data.name } : powerloomFailure(error, response);
    },
    async moveFlow(id, vault, position) {
      const { data, error, response } = await powerloom.PUT("/api/flows/{id}/position", { params: { path: { id } }, body: { vault, position } });

      return data ? { ok: true, value: { id: data.id, version: data.version, position: data.position } } : powerloomFailure(error, response);
    },
    async runFlow(id, vault, target) {
      const body = { vault, target: targetBody(target) };
      const { data, error, response } = await powerloom.POST("/api/flows/{id}/run", { params: { path: { id } }, body });

      return data ? { ok: true, value: executionOf(data) } : powerloomFailure(error, response);
    },
    async cancelFlowExecution(id, vault) {
      const { data, error, response } = await powerloom.POST("/api/flow-executions/{id}/cancel", { params: { path: { id } }, body: { vault } });

      return data ? { ok: true, value: executionOf(data) } : powerloomFailure(error, response);
    },
    async rerunFlowExecution(id, vault, nodeIds, startOver) {
      const { data, error, response } = await powerloom.POST("/api/flow-executions/{id}/rerun", { params: { path: { id } }, body: { vault, nodeIds, startOver } });

      return data ? { ok: true, value: executionOf(data) } : powerloomFailure(error, response);
    },
    async startOverFlowExecution(id, vault, cancelRunning) {
      const { data, error, response } = await powerloom.POST("/api/flow-executions/{id}/start-over", { params: { path: { id } }, body: { vault, cancelRunning } });

      return data ? { ok: true, value: executionOf(data) } : powerloomFailure(error, response);
    },
  };
}

type DefinitionBody = components["schemas"]["FlowDefinitionInput"];

const NO_TEXT = { title: null, description: null, repos: null };

function targetBody(target: FlowTarget): components["schemas"]["FlowTargetInput"] {
  switch (target.kind) {
    case "task": return { kind: "task", pbiId: null, itemId: target.itemId, ...NO_TEXT };
    case "new-task": return { kind: "new-task", pbiId: target.pbiId ?? null, itemId: null, title: target.title, description: target.description, repos: target.repos, approval: target.approval ?? null };
  }
}

// The API's flat node record. What a definition leaves out goes as null (the API stores no null), so its default applies.
function definitionBody(definition: Flow["definition"]): DefinitionBody {
  return {
    nodes: definition.nodes.map((node) => ({ id: node.id, type: node.type, agent: node.agent, kind: node.kind, title: node.title, runs: node.runs ?? null, position: node.position, approval: node.approval ?? null, entry: node.entry ?? null })),
    edges: definition.edges.map((edge) => ({ id: edge.id, from: edge.from, to: edge.to, kind: edge.kind, maxCalls: edge.maxCalls ?? null, mode: edge.mode ?? null })),
    approval: definition.approval ?? null,
    loops: definition.loops?.map((loop) => ({ closingEdge: loop.closingEdge, max: loop.max ?? null, nodes: loop.nodes ?? null, entry: loop.entry ?? null })) ?? null,
    kind: definition.kind ?? null,
  };
}

// Back from the flat record: PowerLoom validated the definition, so the shape is the schema's.
function definitionOf(definition: DefinitionBody): Flow["definition"] {
  return {
    nodes: definition.nodes.map((node) => ({ id: node.id, type: "agent" as const, agent: node.agent ?? "", kind: node.kind ?? "", title: node.title ?? "", position: node.position, ...(node.runs != null ? { runs: node.runs } : {}), ...approvalOf(node.approval), ...entryOf(node.entry) })),
    edges: definition.edges.map((edge) => ({ id: edge.id, from: edge.from, to: edge.to, kind: edge.kind === "optional" ? "optional" : "required", ...ignoredSettingsOf(edge) })),
    ...approvalOf(definition.approval),
    ...loopsOf(definition.loops),
    ...kindOf(definition.kind),
  };
}

// The flow's kind as PowerLoom stored it, or nothing for a flow saved without one (fixed). PowerLoom refuses any other word; one this
// client doesn't know is kept as it came, never read as fixed (a fixed flow would start its workers and take its permissions for an order).
function kindOf(kind: string | null | undefined): Pick<Flow["definition"], "kind"> {
  return kind != null ? { kind: kind as FlowKind } : {};
}

// A node's entry marker (the Coordinator of an orchestrated flow) as PowerLoom stored it, or nothing.
function entryOf(entry: boolean | null | undefined): Pick<FlowAgentNode, "entry"> {
  return entry != null ? { entry } : {};
}

// The call settings earlier versions put on an edge: nothing reads them, and one that was stored is passed on as it came.
function ignoredSettingsOf(edge: DefinitionBody["edges"][number]): Pick<FlowEdge, "maxCalls" | "mode"> {
  return {
    ...(edge.maxCalls != null ? { maxCalls: edge.maxCalls } : {}),
    ...(edge.mode != null ? { mode: edge.mode } : {}),
  };
}

// The loops a save wrote (the closing call, its maximum, the nodes from the entry), or nothing for a flow without loops.
function loopsOf(loops: DefinitionBody["loops"]): Pick<Flow["definition"], "loops"> {
  return loops?.length ? { loops: loops.map((loop) => ({ closingEdge: loop.closingEdge, ...(loop.max != null ? { max: loop.max } : {}), ...(loop.nodes ? { nodes: loop.nodes } : {}), ...(loop.entry ? { entry: loop.entry } : {}) })) } : {};
}

// The approval mode as the schema has it, or nothing: a flow that never set one is "ask".
function approvalOf(approval: string | null | undefined): { approval?: "ask" | "auto" } {
  return approval === "ask" || approval === "auto" ? { approval } : {};
}

function flowOf(saved: components["schemas"]["SavedFlow"]): Flow {
  return { id: saved.id, vault: saved.vault, name: saved.name, version: saved.version, definition: definitionOf(saved.definition), trigger: triggerOf(saved.trigger), triggerFilter: saved.triggerFilter ?? null, schedule: saved.schedule ?? null, approval: saved.approval === "auto" ? "auto" : "ask", createdAt: new Date(saved.createdAt), updatedAt: new Date(saved.updatedAt) };
}

// The flow's trigger as the schema has it; null for a word this client doesn't know.
function triggerOf(trigger: string | null | undefined): Flow["trigger"] {
  return (FLOW_TRIGGERS as readonly (string | null | undefined)[]).includes(trigger) ? (trigger as Flow["trigger"]) : null;
}

function executionOf(view: components["schemas"]["FlowExecutionView"]): FlowExecution {
  return {
    id: view.id,
    flowId: view.flowId,
    flowVersion: view.flowVersion,
    vault: view.vault,
    targetKind: view.targetKind === "task" ? "task" : "pbi",
    pbiId: view.pbiId ?? null,
    // The API's view carries no titles; the Flow app re-reads the execution from the database, which does.
    pbiTitle: null,
    itemId: view.itemId ?? null,
    targetTitle: null,
    status: statusOf(view.status),
    error: view.error ?? null,
    startedAt: new Date(view.startedAt),
    finishedAt: view.finishedAt ? new Date(view.finishedAt) : null,
    definition: definitionOf(view.definition),
    // The API's step view carries no run id; the Flow app re-reads the execution from the database, which does.
    startedOverFrom: view.startedOverFrom ?? null,
    startedOverAs: null,
    warnings: view.warnings ?? [],
    // A run started here is by hand; the Flow app re-reads the execution from the database, which knows the event.
    startedBy: null,
    // The API's view has no tasks: shown as running until the Flow app re-reads it from the database.
    attention: { runInProgress: false, startable: true, waitingForItemId: null, heldReasons: [] },
    factsToConfirm: [],
    retiredFollowUps: [],
    steps: view.steps.map((step) => ({ nodeId: step.nodeId, itemId: step.itemId ?? null, status: step.status as FlowExecution["steps"][number]["status"], runs: step.runs, lastRunId: null, agent: step.agent, kind: step.kind, ...(step.round != null ? { round: step.round } : {}) })),
    loops: view.loops.map((loop) => ({ entry: loop.entry, nodes: loop.nodes, closingEdge: loop.closingEdge, round: loop.round, max: loop.max, stopReason: loop.stopReason === "exited" || loop.stopReason === "limit-reached" ? loop.stopReason : null })),
  };
}

function statusOf(status: string): FlowExecution["status"] {
  return status === "done" || status === "failed" || status === "cancelled" ? status : "running";
}
