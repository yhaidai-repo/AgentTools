import type { HumanTaskStep } from "../models/HumanTaskStep";

export const POWERLOOM_SOURCE = "powerloom";

const AGENT_BUDGET_TALK = /\b(per[- ]run|daily|agent)\b[^.]*\bbudget\b|\bbudget\b[^.]*\b(per[- ]run|daily|agent)\b/i;
const WHAT_TO_DO = "this is a PowerLoom setting: source powerloom with its target";

// The refusals of a person's task whose steps change PowerLoom: a powerloom step must carry its target, a target needs source powerloom,
// and a step in prose that names an agent option or budget is a setting too (a person could not save it from the task).
export function stepTargetProblems(steps: HumanTaskStep[], optionNames: string[]): string | null {
  const problems = steps.map((step, index) => stepProblem(step, index + 1, optionNames)).filter(isProblem);

  return problems.length === 0 ? null : problems.join("; ");
}

function stepProblem(step: HumanTaskStep, number: number, optionNames: string[]): string | null {
  if (step.source === POWERLOOM_SOURCE) {
    return step.target ? null : `step ${number}: source powerloom needs a target`;
  }

  if (step.target) {
    return `step ${number}: a target needs source powerloom`;
  }

  return namesSetting(step, optionNames) ? `step ${number}: ${WHAT_TO_DO}` : null;
}

function namesSetting(step: HumanTaskStep, optionNames: string[]): boolean {
  const text = `${step.action}\n${step.resource}`;
  const lowered = text.toLowerCase();

  return AGENT_BUDGET_TALK.test(text) || optionNames.some((name) => lowered.includes(name.toLowerCase()));
}

function isProblem(problem: string | null): problem is string {
  return problem !== null;
}
