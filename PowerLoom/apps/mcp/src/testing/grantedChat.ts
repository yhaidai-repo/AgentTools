import { actionGrantKey, type AgentDefinition } from "@agenttools/config";
import { AGENT_DEFAULTS, CHAT_AGENT_ID } from "@powerloom/agents";
import { declarationOf, listedUserAction, type UserAction } from "@powerloom/core";

/** The chat agent as a person's grant of the action in vault "test" leaves it. */
export function grantedChat(action: UserAction): AgentDefinition {
  const chat = AGENT_DEFAULTS.find((agent) => agent.id === CHAT_AGENT_ID)!;
  const key = actionGrantKey("test", action.name);

  return { ...chat, capabilities: { ...chat.capabilities, integrations: { ...chat.capabilities.integrations, [key]: true }, actionGrants: { [key]: declarationOf(listedUserAction(action)) } } };
}
