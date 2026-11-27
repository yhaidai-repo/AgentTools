import type { AgentDefinition } from "@agenttools/config";

// "Plan the schedule": no planner service runs, so the agents granted this forecast and save the schedule during their runs
// (user decision 2026-11-27).
export const SCHEDULE_INTEGRATION = "schedule";
export const SCHEDULE_SKILL = "powerloom-scheduling";

export function offersSchedule(agent: AgentDefinition): boolean {
  return agent.capabilities.integrations?.[SCHEDULE_INTEGRATION] === true;
}
