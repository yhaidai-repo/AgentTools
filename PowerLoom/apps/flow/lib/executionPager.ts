import type { ExecutionEntry } from "@/models/ExecutionEntry";
import type { ExecutionPage } from "@/models/ExecutionPage";

// A frame's pager over its flow's executions, newest first: "1 of 12" is the newest; ‹ steps to an older one, › to a newer.

/** The execution a frame shows: the one chosen with the pager while it is still listed, else the newest. */
export function shownExecutionId(entries: readonly ExecutionEntry[], chosenId: string | undefined): string | null {
  const isChosenListed = chosenId !== undefined && entries.some((entry) => entry.id === chosenId);

  if (isChosenListed) {
    return chosenId;
  }

  return entries[0]?.id ?? null;
}

export function pagerPosition(entries: readonly ExecutionEntry[], shownId: string): ExecutionPage {
  return { index: Math.max(0, indexOf(entries, shownId)), total: entries.length };
}

/** The next older execution; null on the oldest. */
export function olderExecutionId(entries: readonly ExecutionEntry[], shownId: string): string | null {
  const index = indexOf(entries, shownId);

  return index >= 0 ? entries[index + 1]?.id ?? null : null;
}

/** The next newer execution; null on the newest. */
export function newerExecutionId(entries: readonly ExecutionEntry[], shownId: string): string | null {
  const index = indexOf(entries, shownId);

  return index > 0 ? entries[index - 1].id : null;
}

function indexOf(entries: readonly ExecutionEntry[], id: string): number {
  return entries.findIndex((entry) => entry.id === id);
}
