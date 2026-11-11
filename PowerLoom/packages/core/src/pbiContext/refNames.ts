import { isResultKind } from "../tasks/items";

const NOT_TASKS = ["question", "finding"];

export function pbiRef(adoId: number): string {
  return `PBI-${adoId}`;
}

export function taskRef(itemId: string): string {
  return `TASK-${itemId}`;
}

export function runRef(runId: number): string {
  return `RUN-${runId}`;
}

export function executionRef(digits: string): string {
  return `FX-${digits}`;
}

// A result is read by its run; only a result without a run (stored before RUN refs, or its run deleted) keeps RESULT-<id>.
export function resultRefOf(result: { id: number; runId: number | null }): string {
  return result.runId === null ? `RESULT-${result.id}` : runRef(result.runId);
}

// Tasks by TASK-<id>; questions, findings and results by their item id.
export function itemRef(item: { id: string; kind: string }): string {
  return NOT_TASKS.includes(item.kind) || isResultKind(item.kind) ? item.id : taskRef(item.id);
}

export function ownerRef(owner: { pbiId: number | null; taskId: string | null }): string {
  return owner.pbiId === null ? taskRef(owner.taskId ?? "") : pbiRef(owner.pbiId);
}
