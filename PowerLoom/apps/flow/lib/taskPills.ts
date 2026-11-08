import type { TaskBucket } from "@powerloom/core/src/models/TaskBucket";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import type { TaskBlocks } from "@/models/TaskBlocks";
import type { TaskOutsideFlow } from "@/models/TaskOutsideFlow";
import { TASK_PILLS, type TaskPill } from "@/models/TaskPill";

/** The pill the address asks for; All without one. */
export function taskPillOf(status: string | undefined): TaskPill {
  return TASK_PILLS.find((pill) => pill === status) ?? "all";
}

/** A step without a task yet (no bucket) only shows under All. */
export function matchesPill(step: { bucket: TaskBucket | null }, pill: TaskPill): boolean {
  return pill === "all" || step.bucket === pill;
}

/** The pills count steps and the tasks outside any flow, across every block. */
export function pillCounts({ executions, outside }: TaskBlocks): Map<TaskPill, number> {
  const rows = [...executions.flatMap((block) => block.steps), ...outside];

  return new Map(TASK_PILLS.map((pill) => [pill, rows.filter((row) => matchesPill(row, pill)).length]));
}

/** The blocks with a step the pill keeps, each with only those steps. */
export function shownBlocks(blocks: readonly ExecutionBlock[], pill: TaskPill): ExecutionBlock[] {
  return blocks.map((block) => ({ ...block, steps: block.steps.filter((step) => matchesPill(step, pill)) })).filter((block) => block.steps.length > 0);
}

/** The tasks outside any flow the pill keeps. */
export function shownOutside(tasks: readonly TaskOutsideFlow[], pill: TaskPill): TaskOutsideFlow[] {
  return tasks.filter((task) => matchesPill(task, pill));
}
