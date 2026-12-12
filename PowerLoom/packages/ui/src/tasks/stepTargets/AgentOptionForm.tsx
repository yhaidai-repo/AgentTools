"use client";

import type { AgentOptionTargetView } from "@powerloom/core/src/models/AgentOptionTargetView";
import { useActionState } from "react";
import { KeptForm } from "../../components/KeptForm";
import { useOnSaved } from "../../components/useOnSaved";
import type { ActionResult } from "../../models/ActionResult";
import type { FormAction } from "../../models/FormAction";

interface AgentOptionFormProps {
  view: AgentOptionTargetView;
  itemId: string;
  action: FormAction;
  /** Told once each time a save went through. */
  onSaved?: (message: string) => void;
}

// One option of an agent, starting from the value the task proposes; the person may change it before saving.
export function AgentOptionForm({ view, itemId, action, onSaved }: AgentOptionFormProps) {
  const [result, dispatch, isSaving] = useActionState<ActionResult | null, FormData>(action, null);
  useOnSaved(result, onSaved);

  return (
    <KeptForm action={dispatch} className="close-item">
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="stepIndex" value={view.stepIndex} />
      <input type="hidden" name="agentId" value={view.agentId} />
      <input type="hidden" name="key" value={view.key} />
      <OptionInput view={view} />
      <p className="muted">{currentText(view)}</p>
      <div className="actions">
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save option"}</button>
        {result && <span className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
      </div>
    </KeptForm>
  );
}

// An option with choices is a list of their labels; the form still posts the chosen number.
function OptionInput({ view }: { view: AgentOptionTargetView }) {
  if (view.choices) {
    return (
      <select name="value" aria-label={view.label} defaultValue={String(view.proposed)}>
        {view.choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select>
    );
  }

  return <input name="value" type="number" aria-label={view.label} min={view.min} max={view.max} step={view.step} defaultValue={view.proposed} required />;
}

function currentText(view: AgentOptionTargetView): string {
  const now = view.choices?.find((choice) => choice.value === view.current)?.label ?? view.current;

  return view.choices ? `Now: ${now}` : `Now: ${now} · allowed ${view.min}–${view.max}`;
}
