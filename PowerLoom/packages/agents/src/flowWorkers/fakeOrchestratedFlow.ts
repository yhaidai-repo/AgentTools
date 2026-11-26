import type { AgentDefinition } from "@agenttools/config";
import type { PowerLoomDb } from "@powerloom/db";
import type { TaskContext } from "../models/TaskContext";

type Row = Record<string, any>;

const at = { x: 0, y: 0 };

// An orchestrated flow for tests: the Coordinator's node "lead" with edges to a reviewer and a planner.
export function nodeOf(id: string, agent: string, entry = false) {
  return { id, type: "agent", agent, kind: agent, title: id, position: at, ...(entry ? { entry: true } : {}) };
}

export function orchestrated(edges: Row[], approval = "auto") {
  const nodes = [nodeOf("lead", "coordinator", true), nodeOf("review", "reviewer"), nodeOf("plan", "planner")];

  return { kind: "orchestrated", approval, nodes, edges: edges.map((edge, index) => ({ id: `e${index}`, from: "lead", kind: "optional", ...edge })) };
}

/** A database that holds the execution's snapshot (none for null), the stored approval questions, as their query answers them, the
 *  task a node already has, as a node key's query finds it (`nodeTasks`: one node's per test), how many tasks earlier runs made
 *  for a worker, as their count reads it (`stored`, read at each query), and the entry's worker tasks not settled yet (`openCalls`). */
export function orchestratedDb(definition: unknown, approvals: Row[] = [], nodeTasks: Row[] = [], stored: { calls: number } = { calls: 0 }, openCalls: string[] = []): PowerLoomDb {
  const rows = definition ? [{ flowId: "FL-1", flowVersion: 1, definition }] : [];
  const rowsOf = (fields?: Row) => {
    if (isCallCountRead(fields)) {
      return [{ calls: stored.calls }];
    }

    if (isOpenCallsRead(fields)) {
      return openCalls.map((id) => ({ id }));
    }

    return isNodeTaskRead(fields) ? nodeTasks : rows;
  };

  // The execution's target model is read through a join; its rows hold no data, so the target has none.
  const from = (fields?: Row) => {
    const chain = { where: async () => rowsOf(fields), innerJoin: () => chain };

    return chain;
  };

  return {
    select: (fields?: Row) => ({ from: () => from(fields) }),
    selectDistinctOn: () => ({ from: () => ({ where: () => ({ orderBy: async () => approvals }) }) }),
  } as unknown as PowerLoomDb;
}

function isCallCountRead(fields: Row | undefined): boolean {
  return fields !== undefined && "calls" in fields;
}

// The open calls read asks for the ids alone.
function isOpenCallsRead(fields: Row | undefined): boolean {
  return fields !== undefined && Object.keys(fields).length === 1 && "id" in fields;
}

// The node task read asks for a task's id and status, the snapshot read for the flow's own fields.
function isNodeTaskRead(fields: Row | undefined): boolean {
  return fields !== undefined && "status" in fields;
}

export function approvalRow(workerId: string, status: string, choice: string | null = null, answeredBy: string | null = choice === null ? null : "human"): Row {
  return { questionId: `Q-12-${workerId}`, workerId, status, answeredBy, choice };
}

export function flowTaskOf(nodeId = "lead") {
  return { id: "XT-12-001", flowExecutionId: "FX-1", data: { flowNodeId: nodeId, key: `FX-1:${nodeId}` }, vault: "docs", pbiId: 12 } as never;
}

export function agentOf(id: string, overrides: Partial<AgentDefinition> = {}): AgentDefinition {
  return {
    id,
    label: id,
    description: `${id} answers questions`,
    enabled: true,
    schedule: null,
    model: { provider: "anthropic", model: "claude-sonnet-5-5" },
    limits: { maxTurns: 30, timeoutMinutes: 10 },
    budgets: { perRunUsd: 2, dailyUsd: 10 },
    capabilities: { webAccess: false, integrations: {} },
    skills: [],
    options: {},
    canAssign: [],
    handles: [],
    waitFor: [],
    optionSpecs: [],
    integrationSpecs: [],
    ...overrides,
  };
}

export function coordinatorContext(db: PowerLoomDb): TaskContext {
  const config = { get: async (id: string) => agentOf(id) };
  const deps = { agentSessionSlots: { takeSlot: async () => null }, config, db, powerloomUrl: "http://powerloom.test" };

  return { deps, agent: agentOf("coordinator") } as unknown as TaskContext;
}
