import { flowMarkersOf } from "../flowSteps";
import { flowExecution, localItem, type PowerLoomDb } from "@powerloom/db";
import { eq, inArray } from "drizzle-orm";
import { LOCAL_ITEMS, topOfChain } from "./itemChain";

type ItemRow = typeof localItem.$inferSelect;

// The task the work of a task without a PBI started from, which names its branch and owns its plan and build versions:
// the target of the flow execution the task belongs to, else the top of its parents. A task that is neither stays its own.
export async function rootTask(db: PowerLoomDb, task: ItemRow): Promise<ItemRow> {
  const executionItemId = await executionItemOf(db, task);

  if (executionItemId === task.id) {
    return task;
  }

  const [root] = executionItemId ? await taskNamed(db, executionItemId) : await topParentOf(db, task);

  return root ?? task;
}

async function executionItemOf(db: PowerLoomDb, task: ItemRow): Promise<string | null> {
  const executionId = flowMarkersOf(task.data)?.flowExecutionId;

  if (!executionId) {
    return null;
  }

  const [execution] = await db.select({ itemId: flowExecution.itemId }).from(flowExecution).where(eq(flowExecution.id, executionId));

  return execution?.itemId ?? null;
}

function taskNamed(db: PowerLoomDb, id: string): Promise<ItemRow[]> {
  return db.select().from(localItem).where(eq(localItem.id, id));
}

function topParentOf(db: PowerLoomDb, task: ItemRow): Promise<ItemRow[]> {
  return db.select().from(localItem).where(inArray(localItem.id, topOfChain(LOCAL_ITEMS, task.id)));
}
