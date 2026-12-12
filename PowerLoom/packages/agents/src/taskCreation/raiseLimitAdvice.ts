import type { TaskCreationLimits } from "./models/TaskCreationLimits";

// How an agent at one of its caps asks for a higher one: a step of a person's task that changes the option in the task itself.
export function raiseLimitAdvice(limits: TaskCreationLimits, key: string): string {
  return `to ask for a higher limit, give that task a step with source powerloom and target {setting: "agent.option", agentId: "${limits.agentId}", key: "${key}", value: <proposed>}`;
}
