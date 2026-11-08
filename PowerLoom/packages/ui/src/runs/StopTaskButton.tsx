"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "../models/ActionResult";

interface StopTaskButtonProps {
  adoId: number | null;
  itemId: string;
  /** The app's server action that stops the task's run. */
  stop: (adoId: number | null, itemId: string) => Promise<ActionResult>;
  /** The app's own confirm window; the browser's when the app has none. */
  confirmStop?: (itemId: string) => Promise<boolean>;
}

// Stops a task's run in progress (user decision 2026-10-26): the agent ends at once, the run keeps its result (or its
// last words as a partial one) and the task is blocked until Re-run, which continues from there.
export function StopTaskButton({ adoId, itemId, stop, confirmStop = confirmInBrowser }: StopTaskButtonProps) {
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
      <button type="button" className="danger" onClick={onStop} disabled={isPending} title="Ends the agent now; the run keeps what it has and the task waits for Re-run">{isPending ? "Stopping…" : "Stop"}</button>
      {message && <span className="muted">{message}</span>}
    </span>
  );
}

async function confirmInBrowser(itemId: string): Promise<boolean> {
  return window.confirm(`Stop the run of ${itemId}? It keeps what it has; Re-run continues from there.`);
}
