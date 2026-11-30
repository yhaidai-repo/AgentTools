import { ITEM_TEXT_LIMITS, type Action } from "@powerloom/core";
import { declarationLines } from "../declarationLines";
import type { ApprovalCall } from "../models/ApprovalCall";
import { inputSummary } from "./inputSummary";
import { plainReason } from "./plainReason";

const TITLE_MAX = 120;
// A person says yes to what they can read in full: a call with a longer input isn't asked about.
const MAX_ASKED_INPUT_CHARS = 10_000;

export function askedInputProblem({ action, input }: ApprovalCall): string | null {
  const length = shownInput(input).length;

  return length > MAX_ASKED_INPUT_CHARS ? `${action.name} didn't run: its input is too long to show a person (${length} characters, at most ${MAX_ASKED_INPUT_CHARS}).` : null;
}

export function approvalTitle({ action }: ApprovalCall): string {
  return `Approve the action ${action.name}`.slice(0, TITLE_MAX);
}

/** The question: who wants to run which action, where, and with what input (cut to fit; the details hold all of it). */
export function approvalGoal(who: string, { action, input }: ApprovalCall, where: string): string {
  const ask = `May ${who} run ${action.name} ${where}?`;
  const withInput = `${ask} With: `;

  return `${withInput}${inputSummary(input, ITEM_TEXT_LIMITS.question - withInput.length)}`.slice(0, ITEM_TEXT_LIMITS.question);
}

export function approvalReason(action: Action<unknown, unknown>): string {
  return `${plainReason(action)} It needs your yes before it runs.`.slice(0, ITEM_TEXT_LIMITS.why);
}

/** What the person approves, in full: the action, what it declares and the input. */
export function approvalDetails({ action, input }: ApprovalCall): string {
  return [
    `## The action ${action.name}`,
    action.description,
    declarationLines(action).map((line) => `- ${line}`).join("\n"),
    "## Input",
    ["```json", shownInput(input), "```"].join("\n"),
    "Approve lets exactly this call, with exactly this input, run once. Reject refuses it.",
  ].join("\n\n");
}

function shownInput(input: unknown): string {
  return JSON.stringify(input, null, 2) ?? "";
}
