import type { ExecutionBlock } from "@/models/ExecutionBlock";
import type { TaskOutsideFlow } from "@/models/TaskOutsideFlow";
import type { TasksPageEntry } from "@/models/TasksPageEntry";

/**
 * The executions and the tasks outside a flow in one list, in the executions' query order: what waits on you first, then
 * what runs, then the latest change. Both come ordered and limited from their own queries; this only interleaves them.
 */
export function tasksPageEntries(executions: readonly ExecutionBlock[], outside: readonly TaskOutsideFlow[]): TasksPageEntry[] {
  return [...executions.map(executionEntry), ...outside.map(taskEntry)].sort(byPageOrder);
}

function executionEntry(block: ExecutionBlock): TasksPageEntry {
  return { kind: "execution", key: block.id, waitsOnYou: block.waitsOnYou, running: block.status === "running", lastChangeAt: block.lastChangeAt, block };
}

function taskEntry(task: TaskOutsideFlow): TasksPageEntry {
  return { kind: "task", key: task.id, waitsOnYou: task.bucket === "you", running: false, lastChangeAt: task.updatedAt, task };
}

function byPageOrder(a: TasksPageEntry, b: TasksPageEntry): number {
  return Number(b.waitsOnYou) - Number(a.waitsOnYou) || Number(b.running) - Number(a.running) || b.lastChangeAt.localeCompare(a.lastChangeAt);
}
