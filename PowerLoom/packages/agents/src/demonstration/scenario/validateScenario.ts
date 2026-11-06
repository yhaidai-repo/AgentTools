import { guideUrlAllowed } from "@powerloom/core";
import { worstCase } from "./framePlan";
import { scenarioSchema, type Scenario } from "./scenarioSchema";
import { MAX_DURATION_MS, MAX_FRAMES } from "./timing";

// A scenario the renderer may run: the right shape, every page inside the task's allowed origins, and a plan that stays
// within the GIF limits even when every target is in the far corner.
export function validateScenario(input: unknown, allowedOrigins: string[]): { scenario: Scenario } | { problems: string[] } {
  const parsed = scenarioSchema.safeParse(input);

  if (!parsed.success) {
    return { problems: parsed.error.issues.map((issue) => `${issue.path.join(".") || "scenario"}: ${issue.message}`) };
  }

  const problems = [...originProblems(parsed.data, allowedOrigins), ...limitProblems(parsed.data)];

  return problems.length > 0 ? { problems } : { scenario: parsed.data };
}

function originProblems(scenario: Scenario, allowedOrigins: string[]): string[] {
  const urls = [scenario.startUrl, ...(scenario.signIn?.url ? [scenario.signIn.url] : []), ...scenario.steps.flatMap((step) => (step.action === "navigate" ? [step.url] : []))];

  return urls.filter((url) => !guideUrlAllowed(url, allowedOrigins)).map((url) => `${url} is outside the task's allowed origins.`);
}

function limitProblems(scenario: Scenario): string[] {
  const plan = worstCase(scenario);
  const problems: string[] = [];

  if (plan.frames > MAX_FRAMES) {
    problems.push(`The plan needs up to ${plan.frames} frames; the limit is ${MAX_FRAMES}. Use fewer steps or shorter typed text.`);
  }

  if (plan.durationMs > MAX_DURATION_MS) {
    problems.push(`The plan runs up to ${Math.round(plan.durationMs / 1000)} s; the limit is ${MAX_DURATION_MS / 1000} s. Use fewer steps.`);
  }

  return problems;
}
