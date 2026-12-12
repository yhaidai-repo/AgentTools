// What a task shows for a step that sets one option of an agent: the option as the agent declares it, its value now and the one the step asks for.
export interface AgentOptionTargetView {
  setting: "agent.option";
  stepIndex: number;
  agentId: string;
  agentLabel: string;
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  /** The only values allowed, each with its label; null for a free number. */
  choices: { value: number; label: string }[] | null;
  current: number;
  proposed: number;
}
