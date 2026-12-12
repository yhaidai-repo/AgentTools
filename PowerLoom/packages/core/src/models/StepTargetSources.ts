import type { AgentConfigStore } from "@agenttools/config";
import type { SkillSummary } from "./SkillSummary";

// What the caller can read for the controls of a task's steps; a source left out makes the controls that need it unavailable.
export interface StepTargetSources {
  agents?: AgentConfigStore;
  skillCatalog?: () => Promise<SkillSummary[]>;
}
