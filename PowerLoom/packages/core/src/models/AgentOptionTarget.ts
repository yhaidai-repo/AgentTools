// A step that sets one numeric option of an agent (its Config → Options).
export interface AgentOptionTarget {
  setting: "agent.option";
  agentId: string;
  key: string;
  value: number;
}
