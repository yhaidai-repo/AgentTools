"use client";

import { neighbourTitle, newerExecution, olderExecution } from "@/lib/executionPager";
import type { ExecutionEntry } from "@/models/ExecutionEntry";

interface ExecutionCardFooterProps {
  /** The flow's executions, newest first. */
  entries: readonly ExecutionEntry[];
  shownId: string;
  /** True while the execution moved to is fetched. */
  busy: boolean;
  onShow(executionId: string): void;
}

// The card's footer: the short buttons "‹ Newer" on the left and "Older ›" on the right, each naming the execution it steps
// to in its tooltip. The direction with nowhere to go is dimmed and inert. Not shown while the flow has a single execution.
export function ExecutionCardFooter({ entries, shownId, busy, onShow }: ExecutionCardFooterProps) {
  if (entries.length < 2) {
    return null;
  }

  const newer = newerExecution(entries, shownId);
  const older = olderExecution(entries, shownId);

  return (
    <footer className="execution-card-footer">
      <StepButton label="‹ Newer" target={newer} busy={busy} onShow={onShow} />
      <StepButton label="Older ›" target={older} busy={busy} onShow={onShow} />
    </footer>
  );
}

function StepButton({ label, target, busy, onShow }: { label: string; target: ExecutionEntry | null; busy: boolean; onShow(executionId: string): void }) {
  const showTarget = () => {
    if (target !== null) {
      onShow(target.id);
    }
  };

  // The tooltip's date is in the viewer's time zone, which the server render does not know.
  return <button type="button" onClick={showTarget} disabled={busy || target === null} title={neighbourTitle(target)} suppressHydrationWarning>{label}</button>;
}
