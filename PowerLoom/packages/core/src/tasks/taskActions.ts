import { RESULT_KINDS } from "./items";
import { taskTypeTitle } from "./customTaskTypes";

export interface TaskAction {
  kind: string;
  label: string;
}

// The fixed list of actions a task is (plan AB, user 2026-11-11): today's task types under the labels people use. An agent's
// "Takes tasks of type" picks from it; the types agents created in the UI add their own. The vault review and the meeting are
// system tasks, so a person doesn't pick them; the legacy design reads as Plan.
export const TASK_ACTIONS: readonly TaskAction[] = [
  { kind: "refinement", label: "Refine" },
  { kind: "research", label: "Research" },
  { kind: "planning", label: "Plan" },
  { kind: "implement", label: "Implement" },
  { kind: "test", label: "Test" },
  { kind: "review", label: "Review" },
  { kind: "demonstration", label: "Demonstrate" },
  { kind: "docs", label: "Document" },
];

// A question, a finding, a human task or a result is another item in the same table, not a task: no flow runs it.
export const NON_TASK_KINDS: readonly string[] = ["question", "human", "finding", ...RESULT_KINDS];

export function isTaskKind(kind: string): boolean {
  return !NON_TASK_KINDS.includes(kind);
}

export function actionLabel(kind: string): string {
  const action = TASK_ACTIONS.find((candidate) => candidate.kind === (kind === "design" ? "planning" : kind));

  return action?.label ?? taskTypeTitle(kind);
}
