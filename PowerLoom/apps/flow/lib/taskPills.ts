import type { BlockStep } from "@/models/BlockStep";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import { TASK_PILLS, type TaskPill } from "@/models/TaskPill";

/** The pill the address asks for; All without one. */
export function taskPillOf(status: string | undefined): TaskPill {
  return TASK_PILLS.find((pill) => pill === status) ?? "all";
}

/** A step without a task yet only shows under All. */
export function matchesPill(step: BlockStep, pill: TaskPill): boolean {
  return pill === "all" || step.bucket === pill;
}

/** The pills count steps, across every block. */
export function pillCounts(blocks: readonly ExecutionBlock[]): Map<TaskPill, number> {
  const steps = blocks.flatMap((block) => block.steps);

  return new Map(TASK_PILLS.map((pill) => [pill, steps.filter((step) => matchesPill(step, pill)).length]));
}

/** The blocks with a step the pill keeps, each with only those steps. */
export function shownBlocks(blocks: readonly ExecutionBlock[], pill: TaskPill): ExecutionBlock[] {
  return blocks.map((block) => ({ ...block, steps: block.steps.filter((step) => matchesPill(step, pill)) })).filter((block) => block.steps.length > 0);
}
