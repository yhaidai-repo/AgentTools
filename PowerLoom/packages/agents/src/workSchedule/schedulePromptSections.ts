import type { AgentDefinition } from "@agenttools/config";
import { SCHEDULE_SKILL, offersSchedule } from "./scheduleIntegration";

const SECTION = [
  "## Work schedule",
  `Your Config lets you plan the work schedule. When your estimate is recorded, or the latest one still holds, and your main output is saved and handed on, load the \`${SCHEDULE_SKILL}\` skill and follow it before \`write_result\`.`,
].join("\n");

/** What the instructions of a run say about the schedule: nothing without the grant. */
export function schedulePromptSections(agent: AgentDefinition): string[] {
  return offersSchedule(agent) ? [SECTION] : [];
}
