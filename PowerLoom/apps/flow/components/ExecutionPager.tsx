"use client";

import { newerExecutionId, olderExecutionId, pagerPosition } from "@/lib/executionPager";
import type { ExecutionEntry } from "@/models/ExecutionEntry";

interface ExecutionPagerProps {
  /** The flow's executions, newest first. */
  entries: readonly ExecutionEntry[];
  shownId: string;
  busy: boolean;
  onShow(executionId: string): void;
}

// "‹ 2 of 12 ›" in a frame's header: 1 is the newest; ‹ steps to an older execution, › to a newer one.
export function ExecutionPager({ entries, shownId, busy, onShow }: ExecutionPagerProps) {
  const position = pagerPosition(entries, shownId);

  return (
    <span className="execution-pager">
      <PagerButton label="Older execution" glyph="‹" targetId={olderExecutionId(entries, shownId)} busy={busy} onShow={onShow} />
      <span className="pager-count">{position.index + 1} of {position.total}</span>
      <PagerButton label="Newer execution" glyph="›" targetId={newerExecutionId(entries, shownId)} busy={busy} onShow={onShow} />
    </span>
  );
}

function PagerButton({ label, glyph, targetId, busy, onShow }: { label: string; glyph: string; targetId: string | null; busy: boolean; onShow(executionId: string): void }) {
  const go = () => {
    if (targetId !== null) {
      onShow(targetId);
    }
  };

  return (
    <button type="button" className="icon-button" onClick={go} disabled={busy || targetId === null} title={label} aria-label={label}>
      {glyph}
    </button>
  );
}
