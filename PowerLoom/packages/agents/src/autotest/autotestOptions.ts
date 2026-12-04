import type { AgentDefinition, AgentOptionSpec } from "@agenttools/config";
import { numberOption } from "../stage";

const DEFAULT_REGRESSION_CASES = 12;

// Autotest's own option: how many saved cases one regression run replays. The rest wait for the next run, which the task starts itself while cases remain.
export const AUTOTEST_OPTIONS: AgentOptionSpec[] = [
  {
    key: "maxRegressionCasesPerRun",
    label: "Regression cases per run",
    description: "How many saved Active test cases one regression run replays. A regression with more cases continues in the next run of the same task, so a run stays inside its turn and budget limits.",
    min: 1,
    max: 50,
    default: DEFAULT_REGRESSION_CASES,
  },
];

/** Autotest's own options taken out of the options and specs another agent copies from it. */
export function withoutAutotestOptions<T extends { options: Record<string, unknown>; optionSpecs: AgentOptionSpec[] }>(agent: T): T {
  const keys = AUTOTEST_OPTIONS.map((spec) => spec.key);

  return { ...agent, options: Object.fromEntries(Object.entries(agent.options).filter(([key]) => !keys.includes(key))), optionSpecs: agent.optionSpecs.filter((spec) => !keys.includes(spec.key)) };
}

export function maxRegressionCasesOf(agent: AgentDefinition): number {
  return numberOption(agent, "maxRegressionCasesPerRun", DEFAULT_REGRESSION_CASES);
}
