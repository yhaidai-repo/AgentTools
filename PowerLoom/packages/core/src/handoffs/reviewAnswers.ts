import type { ReviewAnswers } from "../models/ReviewAnswers";
import { APPROVE_ANSWER, FACTS_CORRECT_OPTION } from "./approvalSteps";

export type ReviewDecision = "approve" | "changes";

const NEXT_HEADING = "\n### ";
const NOTE_HEADING = "### Note";
// The wrapping a person gives a fixed answer: backticks or quotes, a code block, a full stop.
const DECISION_WRAPPING = /^[`"'*.!\s]+|[`"'*.!\s]+$/g;
const CHANGES_PREFIX = /^(request(ed)?\s+)?changes?\s*[:\-–]?\s*/i;
// What a person writes to approve (KI-019): a plain approval word counts as approve; only a changes text asks for changes.
const APPROVAL_WORDS = [APPROVE_ANSWER, "approved", "ok", "okay", "yes", "lgtm"];
const FACTS_CONFIRMED = ["ok", "okay", "yes", "lgtm", ""];

// The answers of a review human task as PowerLoom's FormAnswerText.Resolution writes them (`### <n>. <action>`, a blank line, the answer);
// the backend's HandoffGates.FirstAnswerOf reads step 1 the same way.
export function reviewAnswers(resolution: string | null): ReviewAnswers {
  return { decision: stepAnswer(resolution, 1), facts: stepAnswer(resolution, 2), changes: stepAnswer(resolution, 3), corrections: stepAnswer(resolution, 4), note: noteAnswer(resolution) };
}

// A plain approval word as the person wrote it (HandoffGates.IsApproval): `approve`, `approved`, `ok`, `yes`, `lgtm`; anything
// else around or after it (approve, but …) is a request for changes.
export function isApproval(decision: string): boolean {
  return APPROVAL_WORDS.includes(wordOf(decision));
}

export function decisionOf(decision: string): ReviewDecision {
  return isApproval(decision) ? "approve" : "changes";
}

// The facts check passes with an empty answer, `ok` and the other approval words, or the form's OK.
export function confirmsFacts(facts: string): boolean {
  return FACTS_CONFIRMED.includes(wordOf(facts));
}

// Corrections the person chose in the form without writing any, or wrote as only `correct` or an approval word, say nothing.
export function statesNothingToChange(text: string): boolean {
  const word = wordOf(text.replace(CHANGES_PREFIX, ""));

  return word === "" || isApproval(word) || word === FACTS_CORRECT_OPTION.toLowerCase();
}

function wordOf(text: string): string {
  return text.replace(DECISION_WRAPPING, "").toLowerCase();
}

function stepAnswer(resolution: string | null, step: number): string {
  const start = resolution?.indexOf(`### ${step}.`) ?? -1;

  return start < 0 ? "" : answerAfter(resolution!.slice(start));
}

function noteAnswer(resolution: string | null): string {
  const start = resolution?.indexOf(NOTE_HEADING) ?? -1;

  return start < 0 ? "" : answerAfter(resolution!.slice(start));
}

function answerAfter(section: string): string {
  const answerStart = section.indexOf("\n\n");

  if (answerStart < 0) {
    return "";
  }

  const answer = section.slice(answerStart + 2);
  const end = answer.indexOf(NEXT_HEADING);

  return (end < 0 ? answer : answer.slice(0, end)).trim();
}
