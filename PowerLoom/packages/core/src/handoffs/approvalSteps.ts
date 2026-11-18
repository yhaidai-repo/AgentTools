import { choiceField, noteField } from "../answerForms/decisionForm";
import type { AnswerForm } from "../models/AnswerForm";
import type { HumanTaskStep } from "../models/HumanTaskStep";

// A review human task's fixed answers (gate approve): the backend releases the tasks that depend on it only when step 1
// is answered approve (HandoffGates.cs in the backend reads the first answer); step 2 lets the person correct facts either way.
export const APPROVE_ANSWER = "approve";
export const APPROVE_OPTION = "Approve";
export const REQUEST_CHANGES_OPTION = "Request changes";
export const FACTS_OK_OPTION = "OK";
export const FACTS_CORRECT_OPTION = "Correct";

export function approvalSteps(subject: string): HumanTaskStep[] {
  return [
    { action: `Review ${subject} and decide`, source: "other", resource: "The hand-off above", query: null, timeRange: null, reportBack: "Choose Approve or Request changes in the form" },
    { action: "Check the facts and assumptions it rests on", source: "other", resource: "The hand-off above", query: null, timeRange: null, reportBack: "Choose OK or Correct in the form" },
  ];
}

// The form of that review (KI-018): the two preset choices in the order of the steps, so the gate still reads the decision as
// step 1, and one box for each thing a choice needs said. Facts default to OK.
export function approvalForm(steps: HumanTaskStep[]): AnswerForm {
  const [review, facts] = steps;

  return {
    fields: [
      choiceField("decision", review.action, [APPROVE_OPTION, REQUEST_CHANGES_OPTION]),
      { ...choiceField("facts", facts.action, [FACTS_OK_OPTION, FACTS_CORRECT_OPTION]), required: false, default: FACTS_OK_OPTION },
      noteField("changes", "What to change (for Request changes)"),
      noteField("corrections", "What to correct (for Correct)"),
    ],
  };
}
