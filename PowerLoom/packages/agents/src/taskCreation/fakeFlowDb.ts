import type { FlowDefinition } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { createdTaskOutputs } from "./commitCreatedTasks";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCommitContext } from "./models/TaskCommitContext";

type Row = Record<string, any>;

// A database for the tests of what a run creates inside a flow execution: it holds the execution's snapshot, the only thing the
// builders read (what exists when the step writes is PowerLoom's to decide).
export function fakeFlowDb(options: { definition: FlowDefinition; targetData?: unknown }): { db: PowerLoomDb } {
  const rows = [{ flowId: "FL-1", flowVersion: 2, definition: options.definition, flowName: "Delivery", itemId: null, pbiId: null, data: options.targetData ?? null }];
  const from = () => {
    const chain = { where: async () => rows, innerJoin: () => chain };

    return chain;
  };
  const db = { select: () => ({ from }) } as unknown as PowerLoomDb;

  return { db };
}

/** The item specs the run's created tasks are sent as, in order. */
export async function itemsOf(db: PowerLoomDb, context: TaskCommitContext, tasks: CreatedTask[]): Promise<Row[]> {
  const outputs = await createdTaskOutputs(db, context, tasks);

  return outputs.length === 0 ? [] : (outputs[0].payload as { items: Row[] }).items;
}
