"use client";

import { confirmDialog } from "@powerloom/ui";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/models/ActionResult";
import { createFixTask } from "../actions";

// "Fix all in a task": the confirm lists the comments and linked work items that go in; the task is made on the click and started by hand.
export function FixAllButton({ prId, count, message }: { prId: number; count: number; message: string }) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [isPending, startCreate] = useTransition();

  async function onCreate() {
    const isConfirmed = await confirmDialog({ title: "Fix all in a task?", message, confirmLabel: "Create task" });

    if (!isConfirmed) {
      return;
    }

    startCreate(async () => setResult(await createFixTask(prId)));
  }

  return (
    <span className="actions">
      <button type="button" className="secondary" onClick={onCreate} disabled={isPending}>{isPending ? "Creating…" : `Fix all in a task (${count})`}</button>
      {result && !result.ok && <span className="result-error">{result.message}</span>}
    </span>
  );
}
