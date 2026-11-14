import type { FindingText } from "../models/FindingText";
import type { QuestionText } from "../models/QuestionText";
import type { TextLimitCheck } from "../models/TextLimitCheck";
import { ITEM_TEXT_LIMITS } from "./itemTextLimits";

const QUESTION_ADVICE = "Shorten it: keep the point and cut the background.";
const FINDING_ADVICE = "Shorten it: keep the point; references and links go in evidence, not in the text.";

// What a question's text gets wrong, each as a line that names the field and its limit so the agent can shorten it.
export function questionTextProblems(question: QuestionText, advice: string = QUESTION_ADVICE): string[] {
  const checks: TextLimitCheck[] = [
    { name: "question", text: question.question, limit: ITEM_TEXT_LIMITS.question },
    { name: "why", text: question.why, limit: ITEM_TEXT_LIMITS.why },
    ...optionChecks(question.options),
  ];

  return [...overLimit(checks, advice), ...unknownRecommended(question)];
}

// What a finding's text gets wrong.
export function findingTextProblems(finding: FindingText): string[] {
  const checks: TextLimitCheck[] = [
    { name: "text (what was found)", text: finding.text, limit: ITEM_TEXT_LIMITS.finding },
    { name: "impact", text: finding.impact, limit: ITEM_TEXT_LIMITS.impact },
    { name: "suggested_action", text: finding.action, limit: ITEM_TEXT_LIMITS.action },
    ...optionChecks(finding.options),
    ...evidenceChecks(finding.evidence),
  ];

  return [...overLimit(checks, FINDING_ADVICE), ...tooManyEvidence(finding.evidence)];
}

function optionChecks(options: string[]): TextLimitCheck[] {
  return options.map((text, index) => ({ name: `option ${index + 1}`, text, limit: ITEM_TEXT_LIMITS.option }));
}

function evidenceChecks(evidence: string[]): TextLimitCheck[] {
  return evidence.map((text, index) => ({ name: `evidence ${index + 1}`, text, limit: ITEM_TEXT_LIMITS.evidenceEntry }));
}

function overLimit(checks: TextLimitCheck[], advice: string): string[] {
  return checks
    .filter((check) => check.text.trim().length > check.limit)
    .map((check) => `${check.name} is ${check.text.trim().length} characters; it may be at most ${check.limit}. ${advice}`);
}

function unknownRecommended(question: QuestionText): string[] {
  const recommended = question.recommended?.trim();

  return recommended && !question.options.some((option) => option.trim() === recommended) ? [`recommended "${recommended}" is not one of the options; copy one option exactly.`] : [];
}

function tooManyEvidence(evidence: string[]): string[] {
  return evidence.length > ITEM_TEXT_LIMITS.evidenceEntries ? [`evidence has ${evidence.length} entries; at most ${ITEM_TEXT_LIMITS.evidenceEntries}. Keep the strongest refs or links.`] : [];
}
