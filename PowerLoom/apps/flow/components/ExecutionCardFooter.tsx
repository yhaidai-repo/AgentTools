"use client";

import type { ReactNode } from "react";
import { LocalTime } from "@powerloom/ui";
import { newerExecution, olderExecution } from "@/lib/executionPager";
import type { ExecutionEntry } from "@/models/ExecutionEntry";

interface ExecutionCardFooterProps {
  /** The flow's executions, newest first. */
  entries: readonly ExecutionEntry[];
  shownId: string;
  /** True while the execution moved to is fetched. */
  busy: boolean;
  onShow(executionId: string): void;
}

// The card's footer: "‹ Newer" on the left and "Older · FX-010, <date> ›" on the right, naming the execution each steps
// to. The direction with nowhere to go is dimmed and inert. Not shown while the flow has a single execution.
export function ExecutionCardFooter({ entries, shownId, busy, onShow }: ExecutionCardFooterProps) {
  if (entries.length < 2) {
    return null;
  }

  const newer = newerExecution(entries, shownId);
  const older = olderExecution(entries, shownId);

  return (
    <footer className="execution-card-footer">
      <StepButton target={newer} busy={busy} onShow={onShow}>‹ Newer</StepButton>
      <StepButton target={older} busy={busy} onShow={onShow}><OlderLabel entry={older} /></StepButton>
    </footer>
  );
}

function StepButton({ target, busy, onShow, children }: { target: ExecutionEntry | null; busy: boolean; onShow(executionId: string): void; children: ReactNode }) {
  const showTarget = () => {
    if (target !== null) {
      onShow(target.id);
    }
  };

  return <button type="button" onClick={showTarget} disabled={busy || target === null}>{children}</button>;
}

function OlderLabel({ entry }: { entry: ExecutionEntry | null }) {
  if (entry === null) {
    return <>Older ›</>;
  }

  return <>Older · {entry.id}, <LocalTime date={entry.startedAt} /> ›</>;
}
