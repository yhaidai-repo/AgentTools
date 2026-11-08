import type { FlowTarget } from "@powerloom/core/src/models/FlowTarget";
import { missingTaskFields } from "@powerloom/ui";

export type RunTab = "pbi" | "task" | "new-task";

/** What the Run dialog runs the flow for, or null while the tab has none picked; a new task is read from its form when Run is pressed (`newTaskTarget`). */
export function chosenTarget(tab: RunTab, pbiId: number | null, itemId: string | null): FlowTarget | null {
  if (tab === "pbi") {
    return pbiId === null ? null : { kind: "pbi", pbiId };
  }

  if (tab === "task") {
    return itemId === null ? null : { kind: "task", itemId };
  }

  return null;
}

/** What the New task form says is missing, by input name; a new task names a repo when the flow's agents work in one. */
export function newTaskProblems(form: FormData, needsRepo: boolean): Record<string, string> {
  const problems = missingTaskFields(form);

  if (needsRepo && form.getAll("repos").length === 0) {
    problems.repos = "Pick the repository the agents work in.";
  }

  return problems;
}

/** The new task a filled-in New task form describes. */
export function newTaskTarget(form: FormData): FlowTarget {
  const text = (name: string) => String(form.get(name) ?? "").trim();

  return { kind: "new-task", title: text("title"), description: text("description"), acceptanceCriteria: text("acceptanceCriteria"), repos: form.getAll("repos").map(String) };
}
