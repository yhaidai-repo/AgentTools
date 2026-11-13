import type { RunPick } from "@/models/RunPick";
import type { RunTargets, TaskTarget } from "./targets";

const MAX_PICKS = 5;

/** The Run popover's rows: the open agent tasks that match the search; five at most. */
export function runPicks(targets: RunTargets, query: string): RunPick[] {
  const needle = query.trim().toLowerCase();

  return targets.tasks.filter((task) => matchesTask(task, needle)).map(taskPick).slice(0, MAX_PICKS);
}

function taskPick(task: TaskTarget): RunPick {
  return { id: task.itemId, title: task.title, kind: task.kind, target: { kind: "task", itemId: task.itemId } };
}

function matchesTask(task: TaskTarget, needle: string): boolean {
  return needle === "" || `${task.itemId} ${task.title} ${task.kind} ${task.status} pbi-${task.pbiId ?? ""}`.toLowerCase().includes(needle);
}
