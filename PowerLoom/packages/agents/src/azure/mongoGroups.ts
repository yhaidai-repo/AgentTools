import type { AgentDefinition } from "@agenttools/config";
import type { AgentDeps } from "../models/AgentDeps";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import { LOCAL_MONGO_INTEGRATION } from "../localMongo/localMongoIntegration";
import type { ToolGroup } from "../toolset/models/ToolGroup";
import { grantSource, READ_AZURE_SOURCE } from "../toolset/toolSources";
import { hasReadMongo } from "./mongoAccounts";
import { createLocalMongoSeedTools } from "../localMongo/localMongoSeedTool";
import { createLocalMongoWriteTools } from "../localMongo/localMongoWriteTool";
import { createMongoTools } from "./mongoTools";

// The Mongo tools as the Tools tab names what gave them: the readers come from Read Azure for an agent with that grant, else
// from Local Mongo (one set of tools over every server the agent may read, so the group is named once); mongo_write and mongo_seed
// always from Local Mongo.
export function mongoGroups(deps: AgentDeps, agent: AgentDefinition, access: OutsideAccessContext): ToolGroup[] {
  const source = hasReadMongo(agent) ? READ_AZURE_SOURCE : grantSource(agent, LOCAL_MONGO_INTEGRATION);

  return [
    { source, tools: createMongoTools(deps, agent, access) },
    { source: grantSource(agent, LOCAL_MONGO_INTEGRATION), tools: [...createLocalMongoWriteTools(deps, agent, access), ...createLocalMongoSeedTools(deps, agent, access)] },
  ];
}
