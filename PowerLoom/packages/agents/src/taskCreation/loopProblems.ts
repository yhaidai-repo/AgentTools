import type { CreatedTask } from "./models/CreatedTask";
import { USER } from "./taskTargets";

/** What the hand_off and task_create tools ask before they note a task: why a task type must not be made now, or null (flowCalls loopRefusalOf; none outside a flow). */
export type LoopGuard = (kind: string, earlierKinds: readonly string[], isHandOff: boolean) => Promise<string | null>;

// The tool's problems for a task a loop forbids (a hand-back past the maximum, a hand-back and a hand-on in one run), so the agent
// reads them while it can still choose; the run's commit refuses the hand-back as well.
export async function loopProblems(task: CreatedTask, noted: readonly CreatedTask[], guard: LoopGuard | undefined): Promise<string[]> {
  if (!guard || task.assignee === USER) {
    return [];
  }

  const problem = await guard(task.assignee, noted.filter((earlier) => earlier.assignee !== USER).map((earlier) => earlier.assignee), task.handoff !== null);

  return problem ? [problem] : [];
}
