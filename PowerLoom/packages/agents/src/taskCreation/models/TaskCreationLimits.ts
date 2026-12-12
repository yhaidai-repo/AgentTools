// What one run may still create for agents; tasks for the user are never capped.
export interface TaskCreationLimits {
  /** The creating task's depth; tasks it creates get depth + 1. */
  depth: number;
  maxDepth: number;
  maxPerRun: number;
  maxPerPbi: number;
  /** Agent tasks agents already created on the PBI, before this run. */
  createdOnPbi: number;
  /** The creating agent's id: the step that asks a person to raise a cap names it. */
  agentId: string;
  /** Keys and labels of the options the creating agent's Config has: a step that only names one in prose is refused. */
  optionNames: string[];
}
