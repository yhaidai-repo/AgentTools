import { flowMarkersOf, readExecutionSnapshot } from "@powerloom/core";
import type { localItem, PowerLoomDb } from "@powerloom/db";
import type { OrchestratedCaller } from "./models/OrchestratedCaller";

type ItemRow = typeof localItem.$inferSelect;

/** The task's place in an orchestrated flow; null for any other task, which its agent's Config bounds. A flow task whose execution
 *  can't be read counts, with no definition. */
export async function orchestratedCallerOf(db: PowerLoomDb, task: ItemRow): Promise<OrchestratedCaller | null> {
  const markers = flowMarkersOf(task);

  if (!markers) {
    return null;
  }

  const snapshot = await readExecutionSnapshot(db, markers.flowExecutionId);
  const caller = { taskId: task.id, markers, key: keyOf(task) };

  if (!snapshot) {
    return { ...caller, definition: null };
  }

  return snapshot.definition.kind === "orchestrated" ? { ...caller, definition: snapshot.definition } : null;
}

// The key of the node whose task this is (`data.key`); a task that only inherited the flow's markers has none.
function keyOf(task: ItemRow): string | null {
  const key = (task.data as { key?: unknown } | null)?.key;

  return typeof key === "string" ? key : null;
}
