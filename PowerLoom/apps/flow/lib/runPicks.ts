import type { RunPick } from "@/models/RunPick";
import type { PbiTarget, RunTargets, TaskTarget } from "./targets";

const MAX_PICKS = 5;

/** The Run popover's rows: the open agent tasks, then (with Azure DevOps active) the PBIs that match the search; five at most. */
export function runPicks(targets: RunTargets, query: string): RunPick[] {
  const needle = query.trim().toLowerCase();
  const tasks = targets.tasks.filter((task) => matchesTask(task, needle)).map(taskPick);
  const pbis = targets.adoActive ? targets.pbis.filter((pbi) => matchesPbi(pbi, needle)).map(pbiPick) : [];

  return [...tasks, ...pbis].slice(0, MAX_PICKS);
}

function taskPick(task: TaskTarget): RunPick {
  return { id: task.itemId, title: task.title, kind: task.kind, target: { kind: "task", itemId: task.itemId } };
}

function pbiPick(pbi: PbiTarget): RunPick {
  return { id: `PBI-${pbi.pbiId}`, title: pbi.title, kind: pbi.type, target: { kind: "pbi", pbiId: pbi.pbiId } };
}

function matchesPbi(pbi: PbiTarget, needle: string): boolean {
  return needle === "" || `pbi-${pbi.pbiId} ${pbi.title} ${pbi.status} ${pbi.type}`.toLowerCase().includes(needle);
}

function matchesTask(task: TaskTarget, needle: string): boolean {
  return needle === "" || `${task.itemId} ${task.title} ${task.kind} ${task.status} pbi-${task.pbiId ?? ""}`.toLowerCase().includes(needle);
}
