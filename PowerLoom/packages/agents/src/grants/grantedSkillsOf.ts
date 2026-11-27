import type { AgentDefinition } from "@agenttools/config";
import { SCHEDULE_SKILL, offersSchedule } from "../workSchedule/scheduleIntegration";

/** The skills an agent gets with a grant rather than with its Config's skill list. */
export function grantedSkillsOf(agent: AgentDefinition): string[] {
  return offersSchedule(agent) ? [SCHEDULE_SKILL] : [];
}
