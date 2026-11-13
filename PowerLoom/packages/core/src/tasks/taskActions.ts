import { RESULT_KINDS } from "./items";
import { taskTypeTitle } from "./customTaskTypes";
import { TASK_ACTIONS } from "./taskActionList";

export { TASK_ACTIONS };

// A question, a finding, a human task or a result is another item in the same table, not a task: no flow runs it.
export const NON_TASK_KINDS: readonly string[] = ["question", "human", "finding", ...RESULT_KINDS];

export function isTaskKind(kind: string): boolean {
  return !NON_TASK_KINDS.includes(kind);
}

// What an agent may take: every action, then the types agents added that aren't one.
export function actionKindsWith(customTypes: string[]): string[] {
  return withMissingTypes(TASK_ACTIONS.map((action) => action.kind), customTypes);
}

export function withMissingTypes(types: string[], kept: string[]): string[] {
  return [...types, ...kept.filter((type) => !types.includes(type))];
}

export function actionLabel(kind: string): string {
  const action = TASK_ACTIONS.find((candidate) => candidate.kind === (kind === "design" ? "planning" : kind));

  return action?.label ?? taskTypeTitle(kind);
}
