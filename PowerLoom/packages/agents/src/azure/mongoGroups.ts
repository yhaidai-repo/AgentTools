import type { AgentDefinition } from "@agenttools/config";
import type { AgentDeps } from "../models/AgentDeps";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import { LOCAL_MONGO_INTEGRATION } from "../localMongo/localMongoIntegration";
import type { ToolGroup } from "../toolset/models/ToolGroup";
import { grantSource, READ_AZURE_SOURCE } from "../toolset/toolSources";
import { hasReadMongo } from "./mongoAccounts";
import { createMongoTools } from "./mongoTools";

// The Mongo tools as the Tools tab names what gave them: Read Azure for an agent with that grant, else Local Mongo. They are
// one set of tools over every server the agent may read, so the group is named once.
export function mongoGroups(deps: AgentDeps, agent: AgentDefinition, access: OutsideAccessContext): ToolGroup[] {
  const source = hasReadMongo(agent) ? READ_AZURE_SOURCE : grantSource(agent, LOCAL_MONGO_INTEGRATION);

  return [{ source, tools: createMongoTools(deps, agent, access) }];
}
