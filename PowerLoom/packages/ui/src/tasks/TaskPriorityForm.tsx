"use client";

import { HIGHEST_PRIORITY, LOWEST_PRIORITY, TASK_PRIORITIES } from "@powerloom/core/src/tasks/taskPriorities";
import { useActionState } from "react";
import { KeptForm } from "../components/KeptForm";
import type { ActionResult } from "../models/ActionResult";
import type { FormAction } from "../models/FormAction";

// An agent task's priority on its page (user decision 2026-11-27): agents start tasks with one before tasks without.
export function TaskPriorityForm({ action: setPriorityAction, adoId, itemId, path, priority }: { action: FormAction; adoId: number | null; itemId: string; path: string; priority: number | null }) {
  const [result, action, isPending] = useActionState<ActionResult | null, FormData>(setPriorityAction, null);

  return (
    <KeptForm action={action} className="answer-form">
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="adoId" value={adoId ?? ""} />
      <input type="hidden" name="path" value={path} />
      <label className="field">
        <span>Priority</span>
        <select name="priority" defaultValue={priority ?? ""}>
          <option value="">None</option>
          {TASK_PRIORITIES.map((value) => <option key={value} value={value}>{labelOf(value)}</option>)}
        </select>
      </label>
      <div className="actions">
        <button type="submit" disabled={isPending}>{isPending ? "Saving…" : "Set priority"}</button>
        {result && <span className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
      </div>
    </KeptForm>
  );
}

function labelOf(priority: number): string {
  if (priority === HIGHEST_PRIORITY) {
    return `${priority} (highest)`;
  }

  return priority === LOWEST_PRIORITY ? `${priority} (lowest)` : String(priority);
}
