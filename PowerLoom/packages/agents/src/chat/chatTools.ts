import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { CUSTOM_ACTIONS_SOURCE, EVERY_AGENT, type ActionContext, type UserAction } from "@powerloom/core";
import { ADO_INTEGRATION, createAdoTools } from "../ado/adoTools";
import { createChatAttachmentTool } from "../attachmentTools";
import { createAzureTools } from "../azure/azureTools";
import { SESSION_SQL_TOOLS, WRITES_INTO_SESSION_VAULT } from "../sessionActionLimits";
import { mongoGroups } from "../azure/mongoGroups";
import { actionTools } from "../actionTool";
import { chatTestCaseTools } from "../testCases/testCaseTools";
import { CONFLUENCE_INTEGRATION, createConfluenceTools } from "../confluenceTools";
import { BROWSER_INTEGRATION, createBrowserToolset } from "../browser/browserToolset";
import { chatOwner, createDevHubTools, DEVHUB_INTEGRATION } from "../devHubTools";
import type { AgentDeps } from "../models/AgentDeps";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import { listReposTool } from "../refinement/refinementTools";
import { sqlGroups } from "../sqlGroups";
import { createGitHubReadTools, GITHUB_READ_INTEGRATION } from "../github/githubReadTools";
import { createGoogleDriveTools, GOOGLE_DRIVE_INTEGRATION } from "../googleDrive/googleDriveTools";
import { createAgentDocTools } from "../stage";
import type { ToolGroup } from "../toolset/models/ToolGroup";
import { ACTIONS_SOURCE, grantSource, offeredTools, READ_AZURE_SOURCE, toolsOf } from "../toolset/toolSources";
import { grantedActionTools } from "../userActions/grantedActionTools";
import { withChatLogging } from "./chatToolLogging";
import type { ChatPrincipal } from "./models/ChatPrincipal";
import type { ChatTools } from "./models/ChatTools";
import type { ChatToolset } from "./models/ChatToolset";

// The tools a chat gets through the MCP server (design powerloom-mcp, 2026-10-23): the agents' reading tools, built by
// the same builders with the `chat` agent's grants, plus every PowerLoom command (ref_read, item_close, …). Outside
// reads are logged like an agent's; a denied read raises an access request, without a task to re-run.
export function chatTools(deps: AgentDeps, agent: AgentDefinition, principal: ChatPrincipal, commands: ActionContext): ToolDefinition<any>[] {
  return chatSessionTools(deps, agent, principal, commands).tools;
}

/** A chat session's tools, and what gave each (for the Tools tab). `userActions` are the vault's loaded ones: the session gets those the chat agent is granted. */
export function chatSessionTools(deps: AgentDeps, agent: AgentDefinition, principal: ChatPrincipal, commands: ActionContext, userActions: UserAction[] = []): ChatToolset {
  const access: OutsideAccessContext = { vault: principal.vault, agentId: agent.id, runId: null, owner: chatOwner(principal.sessionId), taskId: null, pbiId: null };
  const readers = readingGroups(deps, agent, access, `CHAT-${principal.sessionId}`);
  const sessionVault = (command: { name: string }) => (WRITES_INTO_SESSION_VAULT.has(command.name) ? { vault: principal.vault } : {});
  const servedTools = new Set<string>();
  const context = { ...commands, sessionVault: principal.vault, servedTools, recordContext: { ...commands.recordContext, sessionId: principal.sessionId } };
  const customGroup = (actions: UserAction[]) => ({ source: CUSTOM_ACTIONS_SOURCE, tools: grantedActionTools(deps.config, agent, principal.vault, actions, context, { log: deps.accessLog, access }) });
  const serve = (groups: ToolGroup[]): ChatTools => {
    const tools = withChatLogging(toolsOf(groups), deps.accessLog, access);

    tools.forEach((tool) => servedTools.add(tool.name));

    return { tools, offered: offeredTools(groups) };
  };
  const opening = serve([...readers, { source: ACTIONS_SOURCE, tools: withoutTaken(actionTools(context, sessionVault), toolsOf(readers)) }, customGroup(userActions)]);

  return { ...opening, addUserActions: (actions) => serve([notYetServed(customGroup(actions), servedTools)]) };
}

function notYetServed(group: ToolGroup, served: ReadonlySet<string>): ToolGroup {
  return { ...group, tools: group.tools.filter((tool) => !served.has(tool.name)) };
}

function withoutTaken(commands: ToolDefinition<any>[], readers: ToolDefinition<any>[]): ToolDefinition<any>[] {
  const taken = new Set([...SESSION_SQL_TOOLS, ...readers.map((tool) => tool.name)]);

  return commands.filter((tool) => !taken.has(tool.name));
}

// read_ref is left out: the chat has the same command as ref_read. The tools a run binds to its task's PBI
// (read_attachment, read_test_cases) take the PBI as an argument here.
function readingGroups(deps: AgentDeps, agent: AgentDefinition, access: OutsideAccessContext, session: string): ToolGroup[] {
  return [
    { source: EVERY_AGENT, tools: [...createAgentDocTools(deps, agent.id, session), listReposTool(deps.db, access.vault), createChatAttachmentTool(deps.db)] },
    { source: grantSource(agent, CONFLUENCE_INTEGRATION), tools: createConfluenceTools(deps, agent, access) },
    ...sqlGroups(deps, agent, access),
    { source: grantSource(agent, GOOGLE_DRIVE_INTEGRATION), tools: createGoogleDriveTools(deps, agent, access) },
    { source: grantSource(agent, GITHUB_READ_INTEGRATION), tools: createGitHubReadTools(deps, agent, access) },
    { source: READ_AZURE_SOURCE, tools: createAzureTools(deps, agent, access) },
    ...mongoGroups(deps, agent, access),
    { source: grantSource(agent, DEVHUB_INTEGRATION), tools: createDevHubTools(deps, agent, access) },
    { source: grantSource(agent, BROWSER_INTEGRATION), tools: createBrowserToolset(deps, agent, access) },
    { source: grantSource(agent, ADO_INTEGRATION), tools: createAdoTools(deps, agent, access, chatTestCaseTools) },
  ];
}
