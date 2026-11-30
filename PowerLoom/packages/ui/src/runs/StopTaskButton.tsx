"use client";

import { useState, useTransition } from "react";
import { confirmDialog } from "../lib/confirmDialog";
import type { ActionResult } from "../models/ActionResult";

interface StopTaskButtonProps {
  adoId: number | null;
  itemId: string;
  /** The app's server action that stops the task's run. */
  stop: (adoId: number | null, itemId: string) => Promise<ActionResult>;
  /** PowerLoom's confirm window by default. */
  confirmStop?: (itemId: string) => Promise<boolean>;
}

// Stops a task's run in progress (user decision 2026-10-26): the agent ends at once, the run keeps its result (or its
// last words as a partial one) and the task is blocked until Continue, which picks up from there.
export function StopTaskButton({ adoId, itemId, stop, confirmStop = askToStop }: StopTaskButtonProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function onStop() {
    if (!(await confirmStop(itemId))) {
      return;
    }

    startTransition(async () => {
      const result = await stop(adoId, itemId);

      setMessage(result.message);
    });
  }

  return (
    <span className="actions">
      <button type="button" className="danger" onClick={onStop} disabled={isPending} title="Ends the agent now; the run keeps what it has and the task waits for Continue">{isPending ? "Stopping…" : "Stop"}</button>
      {message && <span className="muted">{message}</span>}
    </span>
  );
}

function askToStop(itemId: string): Promise<boolean> {
  return confirmDialog({ title: `Stop the run of ${itemId}?`, message: "A run keeps what it has; the task waits for Continue, which picks up from there.", confirmLabel: "Stop run", cancelLabel: "Keep", isDanger: true });
}
