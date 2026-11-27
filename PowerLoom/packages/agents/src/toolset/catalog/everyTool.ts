import type { AgentDefinition } from "@agenttools/config";
import type { SkillInfo, ToolDefinition } from "@agenttools/runtime";
import type { ActionContext } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../../agentDefaults";
import type { AgentRunSession } from "../../AgentRunSession";
import { RefinementWriter } from "../../betterRefinement/RefinementWriter";
import { BROWSER_INTEGRATION } from "../../browser/browserToolset";
import { chatSessionTools } from "../../chat/chatTools";
import { CHAT_AGENT_ID } from "../../chat/models/ChatPrincipal";
import { DEMONSTRATION_INTEGRATION } from "../../demonstration/DemonstrationWriter";
import { DEVHUB_INTEGRATION } from "../../devHubTools";
import { DuplicateGuard } from "../../DuplicateGuard";
import { FIX_TASK_TYPE } from "../../fix/fixTaskType";
import type { RepoAccess } from "../../models/RepoAccess";
import type { TaskContext } from "../../models/TaskContext";
import { openRepos } from "../../repos/openRepos";
import { loadStageSkills } from "../../stage";
import { VaultReviewWriter } from "../../vaultReview/VaultReviewWriter";
import { createFetchDocumentTools } from "../../webDocuments/fetchDocumentTool";
import { createWebDocumentTools } from "../../webDocuments/webDocumentTools";
import { WebPageTexts } from "../../webDocuments/WebPageTexts";
import { AgentToolset, grantedWriters } from "../AgentToolset";
import { ONLY_GRANTED_INTEGRATION } from "../onlyGranted";
import { REPORT_DESK_INTEGRATION } from "../../reportDesk/ReportDeskWriter";
import type { RunWriter } from "../models/RunWriter";
import { anything, dbAnswering, depsOf, globalOf, integrationKeys, repoDepsOf, STAND_IN_AZURE_TOOLS } from "./standIns";

type ItemRow = typeof localItem.$inferSelect;

// The grants that take tools away from a run instead of giving them.
const SWITCHES_OFF = [ONLY_GRANTED_INTEGRATION, REPORT_DESK_INTEGRATION];

// Every tool an agent run or a chat session can be given, built from the real definitions with stand-in services: a run
// with every integration and writer, a fix run (it has the fix writer and the DevHub and browser tools a demonstration run
// narrows), the report desk's run (its grant narrows the tools every agent gets, so it is listed apart), a chat session with every
// integration, and the web document tools a run gets only while its PBI has unread pages.

/** Every tool once, by name; the Azure stand-in's made-up server tools left out. */
export async function everyTool(): Promise<ToolDefinition<any>[]> {
  const tools = [...(await planningRunTools()), ...(await fixRunTools()), ...(await reportDeskRunTools()), ...chatTools(), ...webDocumentTools()];
  const byName = new Map(tools.filter((tool) => !STAND_IN_AZURE_TOOLS.includes(tool.name)).map((tool) => [tool.name, tool]));

  return [...byName.values()];
}

export function planningRunTools(): Promise<ToolDefinition<any>[]> {
  return runToolsOf(everyIntegrationOn(defaultAgent("planning")), "planning");
}

export function reportDeskRunTools(): Promise<ToolDefinition<any>[]> {
  return runToolsOf(defaultAgent("report-desk"), "problem-report");
}

export function fixRunTools(): Promise<ToolDefinition<any>[]> {
  return runToolsOf(withoutIntegration(everyIntegrationOn(defaultAgent("planning")), DEMONSTRATION_INTEGRATION), FIX_TASK_TYPE);
}

export function chatTools(): ToolDefinition<any>[] {
  const agent = everyIntegrationOn(defaultAgent(CHAT_AGENT_ID));

  return chatSessionTools(depsOf(), agent, { vault: "work", client: "catalog", sessionId: "s1" }, {} as ActionContext).tools;
}

export function webDocumentTools(): ToolDefinition<any>[] {
  const run = { adoId: 7, agentId: "planning", taskId: "T-7-001", runId: 1, urls: ["https://example.com/spec"] };

  return [...createFetchDocumentTools(run, new WebPageTexts()), ...createWebDocumentTools(dbAnswering([]), "http://powerloom-url-not-set", run)];
}

function defaultAgent(id: string): AgentDefinition {
  return AGENT_DEFAULTS.find((agent) => agent.id === id)!;
}

function everyIntegrationOn(agent: AgentDefinition): AgentDefinition {
  // "Only granted tools" and the report desk's grant remove tools: the catalog is of every tool, so those stay off (the report desk's own run is listed apart).
  const integrations = Object.fromEntries([BROWSER_INTEGRATION, DEVHUB_INTEGRATION, ...integrationKeys()].map((key) => [key, !SWITCHES_OFF.includes(key)]));

  return { ...agent, capabilities: { ...agent.capabilities, integrations } };
}

function withoutIntegration(agent: AgentDefinition, key: string): AgentDefinition {
  return { ...agent, capabilities: { ...agent.capabilities, integrations: { ...agent.capabilities.integrations, [key]: false } } };
}

export async function runToolsOf(agent: AgentDefinition, kind: string, skills: SkillInfo[] = []): Promise<ToolDefinition<any>[]> {
  return (await runToolsetOf(agent, kind, {}, depsOf(), skills)).tools("first message");
}

/** The run's toolset with its tools made; `input` overrides what the run gives it (an agent session: no writers, isAgentSession). */
export async function runToolsetOf(agent: AgentDefinition, kind: string, input: Partial<Parameters<typeof AgentToolset.open>[3]> = {}, deps = depsOf(), skills: SkillInfo[] = []): Promise<AgentToolset> {
  const none = await loadStageSkills(deps, { ...agent, skills: [] }, null);
  const context = { agent, deps, global: globalOf(), skills: { ...none, skills } } as unknown as TaskContext;
  const task = { id: "T-7-001", kind, pbiId: 7, vault: "demo", title: "Task", body: "", data: {} } as unknown as ItemRow;
  const toolset = await AgentToolset.open(context, { runId: 1, commitRootRunId: 1, spentUsd: 0 } as unknown as AgentRunSession, task, { repos: await openedRepos(agent), guard: DuplicateGuard.none(), depth: 1, writers: preparedWriters(context, task), ...input });

  toolset.tools("first message");

  return toolset;
}

function openedRepos(agent: AgentDefinition): Promise<RepoAccess> {
  const session = { runId: 1, phase: async () => {} } as unknown as AgentRunSession;

  return openRepos({ agent, deps: repoDepsOf() } as unknown as TaskContext, session, [{ vault: "demo", names: ["Repo"] }]);
}

// The writers that only know their tools after the runner built their first-message blocks (a vault's scope, the skills
// to recommend) get that state here, as that step needs the vault, the database and the repos.
function preparedWriters(context: TaskContext, task: ItemRow): RunWriter[] {
  const writers = grantedWriters(context, task);

  writers.forEach(prepareWriter);

  return writers;
}

function prepareWriter(writer: RunWriter): void {
  if (writer instanceof VaultReviewWriter) {
    withVaultScope(writer);
  }

  if (writer instanceof RefinementWriter) {
    withNoRecommendableSkills(writer);
  }
}

function withVaultScope(writer: VaultReviewWriter): void {
  Object.assign(writer, { scope: anything() });
}

function withNoRecommendableSkills(writer: RefinementWriter): void {
  Object.assign(writer, { recommendable: [] });
}
