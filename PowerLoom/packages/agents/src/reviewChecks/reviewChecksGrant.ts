import type { AgentDefinition } from "@agenttools/config";
import { numberOption } from "../stage";
import type { CheckLimits } from "./models/CheckLimits";

/** The grant (an integration key of the agent's Config) that lets a review run its repo's compiler and analyzer checks in a sandbox. Off until the Config ticks it. */
export const REVIEW_CHECKS_INTEGRATION = "reviewChecks";

const DEFAULT_COMMAND_TIMEOUT_MINUTES = 5;
const DEFAULT_TOTAL_MINUTES = 12;
const DEFAULT_MAX_FINDINGS = 30;
const DEFAULT_MAX_FILES = 200;
const MS_PER_MINUTE = 60_000;

export function reviewChecksGranted(agent: AgentDefinition): boolean {
  return agent.capabilities.integrations?.[REVIEW_CHECKS_INTEGRATION] === true;
}

/** What the agent's Config lets the checks spend. */
export function checkLimitsOf(agent: AgentDefinition): CheckLimits {
  return {
    commandTimeoutMs: numberOption(agent, "checkCommandTimeoutMinutes", DEFAULT_COMMAND_TIMEOUT_MINUTES) * MS_PER_MINUTE,
    totalMs: numberOption(agent, "checkTotalMinutes", DEFAULT_TOTAL_MINUTES) * MS_PER_MINUTE,
    maxFindings: numberOption(agent, "maxCheckFindings", DEFAULT_MAX_FINDINGS),
    maxFiles: numberOption(agent, "maxCheckFiles", DEFAULT_MAX_FILES),
  };
}
