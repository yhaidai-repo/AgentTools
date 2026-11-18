import type { ExecutionBlock } from "@/models/ExecutionBlock";
import type { TaskEntryRef } from "@/models/TaskEntryRef";
import type { TaskOutsideFlow } from "@/models/TaskOutsideFlow";
import type { TasksPageEntry } from "@/models/TasksPageEntry";

/**
 * The executions and the tasks outside a flow in one list, in the database's order (the refs': group, then the latest change). The
 * blocks and tasks are loaded by id after the page was chosen, so this only puts each back at its place and names its group.
 */
export function tasksPageEntries(refs: readonly TaskEntryRef[], executions: readonly ExecutionBlock[], outside: readonly TaskOutsideFlow[]): TasksPageEntry[] {
  const blocks = new Map(executions.map((block) => [block.id, block]));
  const tasks = new Map(outside.map((task) => [task.id, task]));

  return refs.flatMap((ref) => entryOf(ref, blocks, tasks));
}

function entryOf(ref: TaskEntryRef, blocks: ReadonlyMap<string, ExecutionBlock>, tasks: ReadonlyMap<string, TaskOutsideFlow>): TasksPageEntry[] {
  const block = ref.kind === "execution" ? blocks.get(ref.id) : undefined;
  const task = ref.kind === "task" ? tasks.get(ref.id) : undefined;

  if (block) {
    return [{ kind: "execution", key: block.id, group: ref.group, block }];
  }

  return task ? [{ kind: "task", key: task.id, group: ref.group, task }] : [];
}
