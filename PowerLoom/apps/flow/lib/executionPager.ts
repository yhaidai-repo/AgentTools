import type { ExecutionEntry } from "@/models/ExecutionEntry";

// A frame's pager over its flow's executions, newest first: "Older" steps to the next one down the list, "Newer" back up.

/** The execution a frame shows: the one chosen with the pager while it is still listed, else the newest. */
export function shownExecutionId(entries: readonly ExecutionEntry[], chosenId: string | undefined): string | null {
  const isChosenListed = chosenId !== undefined && entries.some((entry) => entry.id === chosenId);

  if (isChosenListed) {
    return chosenId;
  }

  return entries[0]?.id ?? null;
}

/** The next older execution; null on the oldest. */
export function olderExecution(entries: readonly ExecutionEntry[], shownId: string): ExecutionEntry | null {
  const index = indexOf(entries, shownId);

  return index >= 0 ? entries[index + 1] ?? null : null;
}

/** The next newer execution; null on the newest. */
export function newerExecution(entries: readonly ExecutionEntry[], shownId: string): ExecutionEntry | null {
  const index = indexOf(entries, shownId);

  return index > 0 ? entries[index - 1] : null;
}

/** What hovering a pager button tells about the execution it steps to: "FX-009 · 11/7/2026, 7:12 PM"; undefined where there is none. */
export function neighbourTitle(entry: ExecutionEntry | null): string | undefined {
  if (entry === null) {
    return undefined;
  }

  const started = new Date(entry.startedAt).toLocaleString(undefined, { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" });

  return `${entry.id} · ${started}`;
}

function indexOf(entries: readonly ExecutionEntry[], id: string): number {
  return entries.findIndex((entry) => entry.id === id);
}
