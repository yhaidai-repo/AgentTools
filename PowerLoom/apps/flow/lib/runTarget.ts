import type { FlowTarget } from "@powerloom/core/src/models/FlowTarget";
import type { NewTaskForm } from "@/models/NewTaskForm";

export type RunTab = "pbi" | "task" | "new-task";

/** What the Run dialog runs the flow for, or null while the tab is not filled in; a new task names a repo when the flow's agents work in one. */
export function chosenTarget(tab: RunTab, pbiId: number | null, itemId: string | null, newTask: NewTaskForm, needsRepo: boolean): FlowTarget | null {
  if (tab === "pbi") {
    return pbiId === null ? null : { kind: "pbi", pbiId };
  }

  if (tab === "task") {
    return itemId === null ? null : { kind: "task", itemId };
  }

  const { title, description, acceptanceCriteria, repos } = newTask;
  const isComplete = [title, description, acceptanceCriteria].every((field) => field.trim() !== "") && (!needsRepo || repos.length > 0);

  return isComplete ? { kind: "new-task", title, description, acceptanceCriteria, repos } : null;
}
