"use client";

import type { AnswerForm } from "@powerloom/core/src/models/AnswerForm";
import type { FactProposalView } from "@powerloom/core/src/facts/factProposalView";
import type { HumanTaskStep } from "@powerloom/core/src/models/HumanTaskStep";
import { stepFieldId } from "@powerloom/core/src/answerForms/formOf";
import { isEveryStepSaved, withSavedLines } from "@powerloom/core/src/stepTargets/savedStepAnswers";
import { useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AnswerButtons } from "../answerForm/AnswerButtons";
import { AnswerFormFields } from "../answerForm/AnswerFormFields";
import { FactProposalActions } from "../answerForm/FactProposalActions";
import { FactProposalComment } from "../answerForm/FactProposalComment";
import { FileInput } from "../components/FileInput";
import { KeptForm } from "../components/KeptForm";
import type { ActionResult } from "../models/ActionResult";
import type { FormAction } from "../models/FormAction";
import { isImplicitSubmit } from "../lib/isImplicitSubmit";
import { hasOwnReject } from "../lib/hasOwnReject";
import { missingAnswers } from "../lib/missingAnswers";
import { withoutDefaults } from "../lib/withoutDefaults";

const NO_SAVED_ANSWERS: Record<number, string> = {};

const BUTTONS: Record<string, { decision: string; label: string; secondary?: boolean }[]> = {
  question: [{ decision: "answer", label: "Answer" }, { decision: "dismiss", label: "Reject", secondary: true }],
  human: [{ decision: "done", label: "Done" }, { decision: "cancel", label: "Cancel task", secondary: true }],
  finding: [{ decision: "answer", label: "Close with answer" }, { decision: "dismiss", label: "Reject", secondary: true }],
};

type DecisionButton = (typeof BUTTONS)[string][number];

// With the form's own buttons the main button is theirs, and a form that offers Reject itself keeps that one "no".
function decisionButtons(kind: string, form: AnswerForm | null): DecisionButton[] {
  const hasFormButtons = form?.fields.some((field) => field.kind === "buttons") ?? false;
  const buttons = (BUTTONS[kind] ?? []).filter((button) => button.secondary || !hasFormButtons);

  return hasOwnReject(form) ? buttons.filter((button) => button.decision !== "dismiss") : buttons;
}

// One open question, human task or finding: a text answer and/or files, then the decision button.
// A structured human task gets one card per step with its answer box inside (user decisions 2026-10-05, 2026-10-18), the
// free box becomes a note. The step views come rendered from the server (they read @powerloom/core, which a client
// component can't import). An item whose agent gave an answer form shows its controls (AnswerFormFields) and its comment
// instead; a buttons field submits the form on click, so the form then has no main button of its own.
export interface CloseItemFormProps {
  /** The app's action that closes the item with the answer and the files. */
  action: FormAction;
  adoId: number | null;
  itemId: string;
  kind: string;
  accept: string;
  steps?: HumanTaskStep[];
  stepViews?: ReactNode[];
  form?: AnswerForm | null;
  /** The question's recommended option, marked on its controls. */
  recommended?: string | null;
  /** The question is a fact proposal: its answer is a row of register buttons and Reject, with the comment collapsed below. */
  factProposal?: FactProposalView | null;
  /** What a saved control wrote for a step, by the step's index: it fills the step's answer, or a line of the comment. */
  savedAnswers?: Record<number, string>;
  /** Press Done once every step has a saved answer. */
  submitWhenComplete?: boolean;
  /** A question only the user answers: its form's stored defaults are ignored. */
  userDecides?: boolean;
}

export function CloseItemForm({ action: closeItem, adoId, itemId, kind, accept, steps = [], stepViews = [], form: storedForm = null, recommended = null, factProposal = null, savedAnswers = NO_SAVED_ANSWERS, submitWhenComplete = false, userDecides = false }: CloseItemFormProps) {
  const form = storedForm && userDecides ? withoutDefaults(storedForm) : storedForm;
  const [result, action, isPending] = useActionState<ActionResult | null, FormData>(closeItem, null);
  const buttonsField = form?.fields.find((field) => field.kind === "buttons");
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [hasComment, setHasComment] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const hasSubmittedDone = useRef(false);

  useEffect(() => {
    const comment = form ? formRef.current?.elements.namedItem("resolution") : null;

    if (comment instanceof HTMLTextAreaElement && Object.keys(savedAnswers).length > 0) {
      comment.value = withSavedLines(comment.value, savedAnswers);
      setHasComment(comment.value.trim() !== "");
    }
  }, [savedAnswers]);

  useEffect(() => {
    const isComplete = submitWhenComplete && isEveryStepSaved(steps.length, savedAnswers);

    if (isComplete && doneRef.current && !hasSubmittedDone.current) {
      hasSubmittedDone.current = true;
      formRef.current?.requestSubmit(doneRef.current);
    }
  }, [savedAnswers]);

  function onInput(event: FormEvent<HTMLFormElement>) {
    const { name, value } = event.target as HTMLTextAreaElement;

    if (name === "resolution") {
      setHasComment(value.trim() !== "");
    }
  }

  // A reject or a cancel needs no answers: only an answer is held back for a required field left empty.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const { submitter } = event.nativeEvent as SubmitEvent;
    const isDecline = submitter?.hasAttribute("formnovalidate") ?? false;
    const found = form && !isDecline ? missingAnswers(form, new FormData(event.currentTarget, submitter)) : {};

    setProblems(found);

    if (Object.keys(found).length > 0) {
      event.preventDefault();
    }
  }

  return (
    <KeptForm ref={formRef} action={action} onSubmit={onSubmit} onInput={onInput} onReset={() => setHasComment(false)} noValidate clearOn={result} className="close-item" onKeyDown={(event) => isImplicitSubmit(event.key, event.target as HTMLElement) && event.preventDefault()}>
      <input type="hidden" name="adoId" value={adoId ?? ""} />
      <input type="hidden" name="itemId" value={itemId} />
      {form && stepViews.length > 0 && <ol className="human-steps">{stepViews.map((view, index) => <li key={index}>{view}</li>)}</ol>}
      {form ? <AnswerFormFields form={form} problems={problems} recommended={recommended} showComment={!factProposal} /> : <StepAnswers steps={steps} stepViews={stepViews} kind={kind} saved={savedAnswers} />}
      <FileInput name="file" accept={accept} />
      <div className="actions">
        {factProposal && <FactProposalActions proposal={factProposal} disabled={isPending} />}
        {buttonsField && !factProposal && <AnswerButtons field={buttonsField} disabled={isPending} hasComment={hasComment} recommended={recommended} />}
        {decisionButtons(kind, form).map((button) => (
          <button key={button.decision} ref={button.decision === "done" ? doneRef : undefined} type="submit" name="decision" value={button.decision} disabled={isPending} formNoValidate={button.secondary} className={button.secondary ? "secondary" : undefined}>
            {button.label}
          </button>
        ))}
        {isPending && <span className="muted">Saving…</span>}
        {result && <span role="alert" className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
      </div>
      {factProposal && <FactProposalComment />}
    </KeptForm>
  );
}

// The answers of a form-less item: a card per step with its answer box, then the box for the note (or the answer).
function StepAnswers({ steps, stepViews, kind, saved }: { steps: HumanTaskStep[]; stepViews: ReactNode[]; kind: string; saved: Record<number, string> }) {
  return (
    <>
      {steps.map((step, index) => (
        <div key={index} className="step-card">
          <span className="step-number">{index + 1}</span>
          <div className="step-body">
            {stepViews[index]}
            <textarea key={saved[index] ?? ""} name={`answer:${stepFieldId(index)}`} rows={3} aria-label={`Answer to step ${index + 1}`} placeholder={step.reportBack} defaultValue={saved[index]} />
          </div>
        </div>
      ))}
      <textarea name="resolution" rows={3} placeholder={resolutionPlaceholder(kind, steps.length > 0)} />
    </>
  );
}

function resolutionPlaceholder(kind: string, hasSteps: boolean): string {
  if (kind !== "human") {
    return "Answer";
  }

  return hasSteps ? "Note (optional)" : "Outcome (optional)";
}
