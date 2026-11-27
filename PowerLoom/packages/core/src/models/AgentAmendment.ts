import type { AgentDefinition } from "@agenttools/config";

/** A change one caller makes to an agent on top of agent.update's input, checked and saved with it. */
export type AgentAmendment = (agent: AgentDefinition) => AgentDefinition;
