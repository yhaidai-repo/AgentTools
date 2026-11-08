"use client";

import { newerExecutionId, olderExecutionId, pagerPosition } from "@/lib/executionPager";
import type { ExecutionEntry } from "@/models/ExecutionEntry";

interface OlderTabProps {
  /** The flow's executions, newest first. */
  entries: readonly ExecutionEntry[];
  shownId: string;
  /** True while the execution moved to is fetched. */
  busy: boolean;
  onShow(executionId: string): void;
}

// The tall tab down a card's right edge: "›" and "older · 1 of 3" step to the next older execution; "‹" above it, once
// on an older one, comes back. Hidden while the flow has a single execution.
export function OlderTab({ entries, shownId, busy, onShow }: OlderTabProps) {
  if (entries.length < 2) {
    return null;
  }

  const position = pagerPosition(entries, shownId);
  const olderId = olderExecutionId(entries, shownId);
  const newerId = newerExecutionId(entries, shownId);

  const showIfAny = (executionId: string | null) => {
    if (executionId !== null) {
      onShow(executionId);
    }
  };

  return (
    <div className="older-tab">
      {newerId !== null && <button type="button" className="older-tab-newer" onClick={() => showIfAny(newerId)} disabled={busy} aria-label="Newer execution">‹</button>}
      <button type="button" className="older-tab-older" onClick={() => showIfAny(olderId)} disabled={busy || olderId === null} aria-label="Older execution">
        <span className="older-tab-glyph">›</span>
        <span className="older-tab-text">older · {position.index + 1} of {position.total}</span>
      </button>
    </div>
  );
}
