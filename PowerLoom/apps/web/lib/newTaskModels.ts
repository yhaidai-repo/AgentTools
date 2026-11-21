import type { AgentDefinition } from "@agenttools/config";
import { agentModelByType, modelPickerOf, withoutRetiredAgents, type ModelPicker } from "@powerloom/core";

/** The New task form's Model select: the catalog by provider, and for each task type the model of the one enabled agent that takes it
 *  (a type several agents take, or none, offers plain "Agent's model"). */
export function newTaskModelPicker(definitions: AgentDefinition[]): ModelPicker {
  const agents = withoutRetiredAgents(definitions).filter((agent) => agent.handles.length > 0);
  const modelOf = Object.fromEntries(agents.map((agent) => [agent.id, agent.model.model]));

  return modelPickerOf(agentModelByType(agents, modelOf));
}
