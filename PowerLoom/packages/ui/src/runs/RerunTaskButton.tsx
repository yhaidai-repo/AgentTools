"use client";

import { useState, useTransition } from "react";
import { noticeDialog } from "../lib/confirmDialog";
import type { ActionResult } from "../models/ActionResult";

interface RerunTaskButtonProps {
  adoId: number | null;
  itemId: string;
  /** The app's server action that reopens the task; startOver (the Re-run button) also drops the last run's conversation and result. */
  rerun: (adoId: number | null, itemId: string, startOver: boolean) => Promise<ActionResult>;
  /** Continue and Re-run as entries of the header's ⋯ menu; the outcome shows in PowerLoom's notice window (the menu closes on the click). */
  inMenu?: boolean;
  /** Continue as the filled button, where it is the header's next step; Re-run stays outlined. */
  isPrimary?: boolean;
}

const CONTINUE_TITLE = "Continues the last run's conversation if it didn't finish";
const RERUN_TITLE = "Runs again from the start, without the last run's conversation or result";

// Reopens a finished agent task; it runs on the agent's next dispatch or "Run now". Continue picks up the last run's
// conversation when that run didn't succeed; Re-run begins a fresh one, without the last result either (user decisions 2026-10-19,
// 2026-10-25; renamed 2026-11-30: the server action's startOver is the Re-run).
export function RerunTaskButton({ adoId, itemId, rerun, inMenu = false, isPrimary = false }: RerunTaskButtonProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function onRerun(startOver: boolean) {
    startTransition(async () => {
      const result = await rerun(adoId, itemId, startOver);

      report(result.message);
    });
  }

  function report(text: string) {
    if (inMenu) {
      void noticeDialog(text);

      return;
    }

    setMessage(text);
  }

  if (inMenu) {
    return (
      <>
        <button type="button" className="menu-item" role="menuitem" onClick={() => onRerun(false)} disabled={isPending} title={CONTINUE_TITLE}>Continue</button>
        <button type="button" className="menu-item" role="menuitem" onClick={() => onRerun(true)} disabled={isPending} title={RERUN_TITLE}>Re-run</button>
      </>
    );
  }

  return (
    <span className="actions">
      <button type="button" className={isPrimary ? undefined : "secondary"} onClick={() => onRerun(false)} disabled={isPending} title={CONTINUE_TITLE}>{isPending ? "Reopening…" : "Continue"}</button>
      <button type="button" className="secondary" onClick={() => onRerun(true)} disabled={isPending} title={RERUN_TITLE}>Re-run</button>
      {message && <span className="muted">{message}</span>}
    </span>
  );
}
