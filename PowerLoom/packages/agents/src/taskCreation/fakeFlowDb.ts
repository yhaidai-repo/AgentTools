import type { FlowDefinition } from "@powerloom/core";
import { flowExecution, handoff, localItem, type PowerLoomDb } from "@powerloom/db";

type Row = Record<string, any>;

export interface FakeFlowOptions {
  definition: FlowDefinition;
  /** The execution's status; running when left out. */
  executionStatus?: string;
  /** The task the execution already has for the node being called (found by its key), if any. */
  existing?: { id: string; status: string; data: Row } | null;
  /** The ids of the node's other required predecessors' tasks that exist. */
  predecessors?: string[];
  /** The review tasks the sender's task handed to a person with gate approve, oldest first. */
  reviews?: string[];
}

export interface FakeFlowDb {
  db: PowerLoomDb;
  /** The local_item rows inserted. */
  saved: Row[];
  /** The handoff rows inserted. */
  handoffs: Row[];
  /** The values written by an update of an existing task. */
  updated: { data: Row }[];
}

// A database for the tests of what a run creates inside a flow execution: the execution's snapshot, the node's task and the
// predecessors' tasks it is asked for, and the rows it writes.
export function fakeFlowDb(options: FakeFlowOptions): FakeFlowDb {
  const saved: Row[] = [];
  const handoffs: Row[] = [];
  const updated: { data: Row }[] = [];
  const db = {
    select: (shape: Row) => ({ from: (table: unknown) => ({ where: () => resultOf(rowsOf(options, table, shape)) }) }),
    execute: async () => ({ rows: [{ id: "AT-7-002", status: options.executionStatus ?? "running" }] }),
    insert: (table: unknown) => ({
      values: async (value: Row) => {
        if (table === localItem) saved.push(value);
        if (table === handoff) handoffs.push(value);
      },
    }),
    update: () => ({ set: (value: { data: Row }) => ({ where: async () => { updated.push(value); } }) }),
    transaction: async (work: (tx: unknown) => Promise<unknown>) => work(db),
  } as unknown as PowerLoomDb;

  return { db, saved, handoffs, updated };
}

// A query that can be awaited as it is or ordered and limited (the review lookup): the newest review comes first.
function resultOf(rows: Row[]): Promise<Row[]> & { orderBy: () => { limit: () => Promise<Row[]> } } {
  return Object.assign(Promise.resolve(rows), { orderBy: () => ({ limit: async () => rows.slice(0, 1) }) });
}

function rowsOf(options: FakeFlowOptions, table: unknown, shape: Row): Row[] {
  if (table === handoff) {
    return [...(options.reviews ?? [])].reverse().map((id) => ({ id }));
  }

  if (table === flowExecution) {
    return [{ flowId: "FL-1", flowVersion: 2, definition: options.definition }];
  }

  if ("status" in shape) {
    return options.existing ? [options.existing] : [];
  }

  return (options.predecessors ?? []).map((id) => ({ id }));
}
