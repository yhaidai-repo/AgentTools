"use client";

import type { AnswerForm } from "@powerloom/core/src/models/AnswerForm";
import type { HumanTaskStep } from "@powerloom/core/src/models/HumanTaskStep";
import { stepFieldId } from "@powerloom/core/src/answerForms/formOf";
import { useActionState, type ReactNode } from "react";
import { FileInput } from "../components/FileInput";
import { KeptForm } from "../components/KeptForm";
import type { ActionResult } from "../models/ActionResult";
import type { FormAction } from "../models/FormAction";
import { isImplicitSubmit } from "../lib/isImplicitSubmit";
import { AnswerButtons, FormFieldControl } from "./FormFieldControl";

const BUTTONS: Record<string, { decision: string; label: string; secondary?: boolean }[]> = {
  question: [{ decision: "answer", label: "Answer" }, { decision: "dismiss", label: "Dismiss", secondary: true }],
  human: [{ decision: "done", label: "Done" }, { decision: "cancel", label: "Cancel task", secondary: true }],
  finding: [{ decision: "answer", label: "Close with answer" }, { decision: "dismiss", label: "Dismiss", secondary: true }],
};

// One open question, human task or finding: a text answer and/or files, then the decision button.
// A structured human task gets one card per step with its answer box inside (user decisions 2026-10-05, 2026-10-18), the
// free box becomes a note. The step views come rendered from the server (they read @powerloom/core, which a client
// component can't import). An item whose agent gave an answer form shows its controls instead (stage 3's plain fallback); a
// buttons field submits the form on click, so the form then has no main button of its own, and the box below is its comment.
interface CloseItemFormProps {
  /** The app's action that closes the item with the answer and the files. */
  action: FormAction;
  adoId: number | null;
  itemId: string;
  kind: string;
  accept: string;
  steps?: HumanTaskStep[];
  stepViews?: ReactNode[];
  form?: AnswerForm | null;
}

export function CloseItemForm({ action: closeItem, adoId, itemId, kind, accept, steps = [], stepViews = [], form = null }: CloseItemFormProps) {
  const [result, action, isPending] = useActionState<ActionResult | null, FormData>(closeItem, null);
  const buttonsField = form?.fields.find((field) => field.kind === "buttons");

  return (
    <KeptForm action={action} clearOn={result} className="close-item" onKeyDown={(event) => isImplicitSubmit(event.key, event.target as HTMLElement) && event.preventDefault()}>
      <input type="hidden" name="adoId" value={adoId ?? ""} />
      <input type="hidden" name="itemId" value={itemId} />
      {form && stepViews.length > 0 && <ol className="human-steps">{stepViews.map((view, index) => <li key={index}>{view}</li>)}</ol>}
      {form?.fields.filter((field) => field.kind !== "buttons").map((field) => <FormFieldControl key={field.id} field={field} />)}
      {buttonsField && <AnswerButtons field={buttonsField} disabled={isPending} />}
      {!form && steps.map((step, index) => (
        <div key={index} className="step-card">
          <span className="step-number">{index + 1}</span>
          <div className="step-body">
            {stepViews[index]}
            <textarea name={`answer:${stepFieldId(index)}`} rows={3} aria-label={`Answer to step ${index + 1}`} placeholder={step.reportBack} />
          </div>
        </div>
      ))}
      <textarea name="resolution" rows={3} placeholder={resolutionPlaceholder(kind, steps.length > 0, form !== null)} />
      <FileInput name="file" accept={accept} />
      <div className="actions">
        {BUTTONS[kind]?.filter((button) => !(buttonsField && !button.secondary)).map((button) => (
          <button key={button.decision} type="submit" name="decision" value={button.decision} disabled={isPending} formNoValidate={button.secondary} className={button.secondary ? "secondary" : undefined}>
            {button.label}
          </button>
        ))}
        {isPending && <span className="muted">Saving…</span>}
        {result && <span className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
      </div>
    </KeptForm>
  );
}

function resolutionPlaceholder(kind: string, hasSteps: boolean, hasForm: boolean): string {
  if (hasForm) {
    return "Comment (optional)";
  }

  if (kind !== "human") {
    return "Answer";
  }

  return hasSteps ? "Note (optional)" : "Outcome (optional)";
}
