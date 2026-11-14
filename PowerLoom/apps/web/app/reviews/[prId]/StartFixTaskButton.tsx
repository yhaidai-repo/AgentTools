"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/models/ActionResult";
import { startFixTask } from "../actions";

// Start runs this fix task and nothing else of the agent's: a fix task is never started by a schedule (user decision 2026-11-14).
export function StartFixTaskButton({ prId, taskId, disabled }: { prId: number; taskId: string; disabled: boolean }) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [isPending, startRun] = useTransition();

  return (
    <span className="actions">
      <button type="button" className="secondary small" disabled={disabled || isPending} onClick={() => startRun(async () => setResult(await startFixTask(prId, taskId)))}>{isPending ? "Starting…" : "Start"}</button>
      {result && <span className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
    </span>
  );
}
