import type { FlowDefinition } from "@powerloom/core";
import { flowExecution, handoff, localItem, type PowerLoomDb } from "@powerloom/db";

type Row = Record<string, any>;

export interface FakeFlowOptions {
  definition: FlowDefinition;
  /** The task the execution already has for the node being called (found by its key), if any. */
  existing?: { id: string; status: string; data: Row } | null;
  /** The ids of the node's other required predecessors' tasks that exist. */
  predecessors?: string[];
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
    select: (shape: Row) => ({ from: (table: unknown) => ({ where: async () => rowsOf(options, table, shape) }) }),
    execute: async () => ({ rows: [{ id: "AT-7-002" }] }),
    insert: (table: unknown) => ({
      values: async (value: Row) => {
        if (table === localItem) saved.push(value);
        if (table === handoff) handoffs.push(value);
      },
    }),
    update: () => ({ set: (value: { data: Row }) => ({ where: async () => { updated.push(value); } }) }),
  } as unknown as PowerLoomDb;

  return { db, saved, handoffs, updated };
}

function rowsOf(options: FakeFlowOptions, table: unknown, shape: Row): Row[] {
  if (table === flowExecution) {
    return [{ flowId: "FL-1", flowVersion: 2, definition: options.definition }];
  }

  if ("status" in shape) {
    return options.existing ? [options.existing] : [];
  }

  return (options.predecessors ?? []).map((id) => ({ id }));
}
