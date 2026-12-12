"use client";

import type { AgentBudgetTargetView } from "@powerloom/core/src/models/AgentBudgetTargetView";
import { useActionState } from "react";
import { KeptForm } from "../../components/KeptForm";
import { useOnSaved } from "../../components/useOnSaved";
import type { ActionResult } from "../../models/ActionResult";
import type { FormAction } from "../../models/FormAction";

interface AgentBudgetFormProps {
  view: AgentBudgetTargetView;
  itemId: string;
  action: FormAction;
  /** Told once each time a save went through. */
  onSaved?: (message: string) => void;
}

// An agent's budgets in dollars, starting from the amounts the task proposes; a field the task leaves out stays empty and keeps that budget.
export function AgentBudgetForm({ view, itemId, action, onSaved }: AgentBudgetFormProps) {
  const [result, dispatch, isSaving] = useActionState<ActionResult | null, FormData>(action, null);
  useOnSaved(result, onSaved);

  return (
    <KeptForm action={dispatch} className="close-item">
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="stepIndex" value={view.stepIndex} />
      <input type="hidden" name="agentId" value={view.agentId} />
      <label>Per run ($) <input name="perRunUsd" type="number" min={0} step="any" defaultValue={view.proposed.perRunUsd ?? ""} placeholder={String(view.current.perRunUsd)} /></label>
      <label>Per day ($) <input name="dailyUsd" type="number" min={0} step="any" defaultValue={view.proposed.dailyUsd ?? ""} placeholder={String(view.current.dailyUsd)} /></label>
      <p className="muted">Now: ${view.current.perRunUsd} per run, ${view.current.dailyUsd} per day. An empty field keeps its budget.</p>
      <div className="actions">
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save budgets"}</button>
        {result && <span className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
      </div>
    </KeptForm>
  );
}
