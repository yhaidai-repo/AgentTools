"use client";

import { confirmDialog } from "@powerloom/ui";
import { useState, useTransition } from "react";
import type { FlowWorkerTarget } from "@powerloom/core/src/models/FlowWorkerTarget";
import { cancelWorkerAction } from "@/app/actions";
import { cancelWorkerOptions } from "@/lib/cancelWorkerOptions";

// A session is still ending when its stop is accepted; a task is closed by the time the action answers.
const CANCELLED_MESSAGES: Record<FlowWorkerTarget["kind"], string> = { session: "Stopping…", task: "Cancelled" };

// Cancel on one worker of an execution (Coordination): asks first, then cancels that worker alone. A refusal is said beside it.
export function CancelWorkerButton({ executionId, label, worker }: { executionId: string; label: string; worker: FlowWorkerTarget }) {
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function onCancel() {
    if (!(await confirmDialog(cancelWorkerOptions(label, worker.kind)))) {
      return;
    }

    startTransition(async () => {
      const outcome = await cancelWorkerAction(executionId, worker);

      setMessage(outcome.ok ? CANCELLED_MESSAGES[worker.kind] : outcome.error);
    });
  }

  return (
    <span className="actions">
      <button type="button" className="danger small" onClick={onCancel} disabled={isPending} aria-label={`Cancel ${label}`}>Cancel</button>
      {message && <span className="muted">{message}</span>}
    </span>
  );
}
