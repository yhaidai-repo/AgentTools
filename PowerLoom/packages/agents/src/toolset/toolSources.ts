import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import type { OfferedTool } from "@powerloom/core";
import type { ToolGroup } from "./models/ToolGroup";
import { parametersOf } from "./toolParameters";
import { summaryOf } from "./toolsPromptSection";

// What gives a tool, as the Tools tab's All tools panel names it. A grant is named as the Config page names it.
export const SKILLS_SOURCE = "Skills";
export const HAND_ON_SOURCE = "Task types it may hand on";
export const AGENT_SESSION_SOURCE = "Agents it may start";
export const READ_AZURE_SOURCE = "Read Azure";
// The value stays "PowerLoom commands": stored tool offers (config rows toolsOffered and toolsKnown) carry it.
export const ACTIONS_SOURCE = "PowerLoom commands";
/** No Config switch: the entry of an Auto orchestrated flow gets it from the flow (user decision 2026-11-26). */
export const AUTO_COORDINATION_SOURCE = "Coordinator of an Auto flow";

export function grantSource(agent: AgentDefinition, key: string): string {
  return agent.integrationSpecs?.find((spec) => spec.key === key)?.label ?? key;
}

export function toolsOf(groups: ToolGroup[]): ToolDefinition<any>[] {
  return groups.flatMap((group) => group.tools);
}

/** The tools as the Tools tab lists them: each once, with its description's first sentence, what gave it, its parameters
 *  and its annotations (a chat's after its read-only hints). */
export function offeredTools(groups: ToolGroup[]): OfferedTool[] {
  const tools = groups.flatMap((group) => group.tools.map((tool) => ({ tool, source: group.source })));
  const firsts = tools.filter((entry, index) => tools.findIndex((other) => other.tool.name === entry.tool.name) === index);

  return firsts.map(({ tool, source }) => ({ name: tool.name, summary: summaryOf(tool.description), source, parameters: parametersOf(tool.input), ...annotationsOf(tool) }));
}

// Left out when the definition has none, so the Tools tab reads them as unknown rather than as writing.
function annotationsOf(tool: ToolDefinition<any>): Pick<OfferedTool, "annotations"> {
  return tool.annotations ? { annotations: { ...tool.annotations } } : {};
}
