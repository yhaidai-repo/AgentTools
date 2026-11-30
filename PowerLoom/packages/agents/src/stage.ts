import type { AgentDefinition, AgentsGlobal } from "@agenttools/config";
import { workItem } from "@powerloom/db";
import { createDocTools, listSkills, loadSkills, type ToolDefinition } from "@agenttools/runtime";
import { eq } from "drizzle-orm";
import { BudgetGuard } from "@agenttools/usage";
import type { AgentDeps } from "./models/AgentDeps";
import type { StageSkills } from "./models/StageSkills";
import type { OutsideAccessContext } from "@powerloom/core";
import { stackOwner } from "./devHubTools";
import { conversationTrace } from "./resume/conversationTrace";
import { grantedSkillsOf } from "./grants/grantedSkillsOf";
import { skillsPromptSection } from "./skills/skillsPromptSection";

// Pieces every agent shares: daily budgets, skills, docs read.
export function dailyGuard(deps: AgentDeps, agent: AgentDefinition, global: AgentsGlobal): BudgetGuard {
  return new BudgetGuard({
    perRunUsd: null,
    daily: [{ match: { agent: agent.id }, limitUsd: agent.budgets.dailyUsd }, { match: {}, limitUsd: global.dailyBudgetUsd }],
  }, deps.usageStore);
}

// The agent's configured skills (a missing one fails the run), then the PBI's skills and those its grants bring (a missing
// one is skipped). A task without a PBI gets no PBI skills.
export async function loadStageSkills(deps: AgentDeps, agent: AgentDefinition, pbiId: number | null): Promise<StageSkills> {
  const [pbi] = pbiId === null ? [] : await deps.db.select({ skills: workItem.skills }).from(workItem).where(eq(workItem.adoId, pbiId));
  const folders = await deps.skillFolders();
  const available = (await listSkills(folders)).skills.map((skill) => skill.name);
  const pbiNames = (pbi?.skills ?? []).map((skill) => skill.name).filter((name) => !agent.skills.includes(name));
  const fromPbi = pbiNames.filter((name) => available.includes(name));
  const fromGrants = grantedSkillsOf(agent).filter((name) => available.includes(name) && !agent.skills.includes(name) && !fromPbi.includes(name));
  const names = [...agent.skills, ...fromPbi, ...fromGrants];
  // Older agent configurations or PBI recommendations may still name the compatibility skill.
  if (names.includes("powerloom-better-review") && !names.includes("powerloom-code-review")) names.push("powerloom-code-review");
  const skills = await loadSkills(folders, names);

  return {
    skills,
    promptSection: skillsPromptSection(skills),
    configured: agent.skills,
    fromPbi,
    skipped: pbiNames.filter((name) => !available.includes(name)),
  };
}

// What the executors put in their `context` phase, so the trace shows where each skill came from.
export function skillsTrace(skills: StageSkills): Record<string, string[]> {
  return { configured: skills.configured, fromPbi: skills.fromPbi, skippedPbiSkills: skills.skipped };
}

// The docs vault tools every agent gets; what it reads and searches goes to the vault's usage log (user decision 2026-10-02).
// Another vault's root (a tech-writer actualize task) gets the same tools without the docs vault's log and exclusions.
// `session` labels the usage log: `RUN-<id>` for a run, `CHAT-<id>` for a chat session. `logsUse` is false for a run whose
// reads are no use of the notes (a vault review's).
export function createAgentDocTools(deps: AgentDeps, agentId: string, session: string, root = deps.docsRoot, logsUse = true): ToolDefinition<any>[] {
  const isDocsVault = root === deps.docsRoot;
  const usageLog = isDocsVault && logsUse ? deps.docUsageLog : null;
  const onUse = usageLog ? (paths: string[], kind: "read" | "search") => usageLog.record(paths, kind, agentId, session) : undefined;

  return createDocTools({ root, exclude: isDocsVault ? deps.docsExclude : [], onUse });
}

// Every doc a run opened with read_doc, from its trace: the automatic part of the handoff to the next stage.
export async function docsReadInRun(deps: AgentDeps, runId: number): Promise<string[]> {
  const events = await conversationTrace(deps, runId);
  const paths = events
    .filter((event) => event.type === "tool_call" && event.payload.name === "read_doc")
    .map((event) => String((event.payload.input as { path?: string } | undefined)?.path ?? ""))
    .filter(Boolean);

  return [...new Set(paths)];
}

// Who is reading, for the data access log: the run, its agent and task, the task's PBI and vault.
export function outsideAccessContext(agentId: string, runId: number, task: { id: string; pbiId: number | null; vault: string }): OutsideAccessContext {
  return { vault: task.vault, agentId, runId, owner: stackOwner(runId), taskId: task.id, pbiId: task.pbiId };
}

// Confluence pages the agent read successfully in this run (read_confluence_page calls whose result wasn't an error).
export async function confluencePagesReadInRun(deps: AgentDeps, runId: number): Promise<string[]> {
  const events = await conversationTrace(deps, runId);
  const failed = new Set(events.filter((event) => event.type === "tool_result" && event.payload.isError === true).map((event) => String(event.payload.callId)));
  const urls = events
    .filter((event) => event.type === "tool_call" && event.payload.name === "read_confluence_page" && !failed.has(String(event.payload.callId)))
    .map((event) => String((event.payload.input as { url?: string } | undefined)?.url ?? ""))
    .filter(Boolean);

  return [...new Set(urls)];
}

export function numberOption(agent: AgentDefinition, name: string, fallback: number): number {
  const value = agent.options[name];

  return typeof value === "number" ? value : fallback;
}
