const PLAN_HINT = "Ask: a person approves the plan before implementation";
const RESULT_HINT = "Ask: a person reviews the result and answers the agent's questions";

// What Ask means for a task of this type: only a planning task has a plan to approve; every other agent's run waits for
// a person's review of what it hands on and for the answers to its questions.
export function approvalHint(type: string): string {
  return type === "planning" ? PLAN_HINT : RESULT_HINT;
}
