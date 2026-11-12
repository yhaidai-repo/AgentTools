/** A sub-agent the runner gives a run by name (the Agent tool's `subagent_type`), read from a place the agent cannot write. */
export interface SubagentDefinition {
  description: string;
  /** The sub-agent's instructions. */
  prompt: string;
  /** The tools it may use; the run's own when left out. */
  tools?: string[];
  /** Tools it may not use, whatever `tools` says. */
  disallowedTools?: string[];
}
