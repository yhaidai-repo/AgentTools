import type { AgentConfigStore, AgentDefinition } from "@agenttools/config";
import { workItem, type PbiSkill, type PowerLoomDb } from "@powerloom/db";
import { and, eq, inArray } from "drizzle-orm";
import { isHumanTaskData } from "../humanTasks";
import type { AgentBudgetTarget } from "../models/AgentBudgetTarget";
import type { AgentOptionTarget } from "../models/AgentOptionTarget";
import type { HumanStepTarget } from "../models/HumanStepTarget";
import type { ItemDetail } from "../models/ItemDetail";
import type { PbiBranchTarget } from "../models/PbiBranchTarget";
import type { PbiRepoEntry } from "../models/PbiRepoEntry";
import type { PbiReposTarget } from "../models/PbiReposTarget";
import type { PbiSkillsTarget } from "../models/PbiSkillsTarget";
import type { SettingPageTarget } from "../models/SettingPageTarget";
import type { SkillSummary } from "../models/SkillSummary";
import type { StepTargetSources } from "../models/StepTargetSources";
import type { StepTargetView } from "../models/StepTargetView";
import type { UnavailableTargetView } from "../models/UnavailableTargetView";
import { isRecommendableSkill } from "../pbiSkills";
import { pbiRepoEntries } from "../pbiRepos";
import { enabledRepos } from "../repos";

interface PbiFacts {
  skills: PbiSkill[];
  workBranch: string | null;
  workBaseBranch: string | null;
  parentId: number | null;
}

interface TargetFacts {
  pbis: Map<number, PbiFacts>;
  repos: Map<number, PbiRepoEntry[]>;
  agents: Map<string, AgentDefinition | null>;
  repoCatalog: string[];
  skillCatalog: SkillSummary[];
  hasAgentStore: boolean;
}

type TargetOf<S extends HumanStepTarget["setting"]> = Extract<HumanStepTarget, { setting: S }>;

// One entry per step of a human task: null for a step without a target, else what the step's control starts from. The
// PBIs and agents the steps name are read once each, whatever the number of steps.
export async function loadStepTargets(db: PowerLoomDb, sources: StepTargetSources, item: ItemDetail["item"]): Promise<(StepTargetView | null)[]> {
  const targets = stepTargetsOf(item);
  const facts = await loadFacts(db, sources, item.vault, targets.filter((target) => target !== null));

  return targets.map((target, stepIndex) => (target === null ? null : viewOf(target, stepIndex, facts)));
}

function stepTargetsOf(item: ItemDetail["item"]): (HumanStepTarget | null)[] {
  return isHumanTaskData(item.data) ? item.data.steps.map((step) => step.target ?? null) : [];
}

function ofSetting<S extends HumanStepTarget["setting"]>(targets: HumanStepTarget[], setting: S): TargetOf<S>[] {
  return targets.filter((target): target is TargetOf<S> => target.setting === setting);
}

function distinct<T>(values: T[]): T[] {
  return [...new Set(values)];
}

async function loadFacts(db: PowerLoomDb, sources: StepTargetSources, vault: string, targets: HumanStepTarget[]): Promise<TargetFacts> {
  const pbiIds = distinct([...ofSetting(targets, "pbi.repos"), ...ofSetting(targets, "pbi.skills"), ...ofSetting(targets, "pbi.branch")].map((target) => target.adoId));
  const repoIds = distinct(ofSetting(targets, "pbi.repos").map((target) => target.adoId));
  const agentIds = distinct([...ofSetting(targets, "agent.option"), ...ofSetting(targets, "agent.budget"), ...ofSetting(targets, "page")].flatMap((target) => (target.agentId ? [target.agentId] : [])));
  const [pbis, repos, agents, repoCatalog, skillCatalog] = await Promise.all([
    loadPbiFacts(db, vault, pbiIds),
    loadRepoEntries(db, repoIds),
    loadAgents(sources.agents, agentIds),
    repoIds.length > 0 ? loadRepoCatalog(db, vault) : [],
    ofSetting(targets, "pbi.skills").length > 0 ? loadSkillCatalog(sources) : [],
  ]);

  return { pbis, repos, agents, repoCatalog, skillCatalog, hasAgentStore: sources.agents !== undefined };
}

async function loadPbiFacts(db: PowerLoomDb, vault: string, adoIds: number[]): Promise<Map<number, PbiFacts>> {
  if (adoIds.length === 0) {
    return new Map();
  }

  const rows = await db
    .select({ adoId: workItem.adoId, skills: workItem.skills, workBranch: workItem.workBranch, workBaseBranch: workItem.workBaseBranch, parentId: workItem.parentId })
    .from(workItem)
    .where(and(inArray(workItem.adoId, adoIds), eq(workItem.vault, vault)));

  return new Map(rows.map((row) => [row.adoId, row]));
}

async function loadRepoEntries(db: PowerLoomDb, adoIds: number[]): Promise<Map<number, PbiRepoEntry[]>> {
  const entries = await Promise.all(adoIds.map(async (adoId) => [adoId, await pbiRepoEntries(db, adoId)] as const));

  return new Map(entries);
}

async function loadRepoCatalog(db: PowerLoomDb, vault: string): Promise<string[]> {
  return (await enabledRepos(db, vault)).map((row) => row.name);
}

async function loadSkillCatalog(sources: StepTargetSources): Promise<SkillSummary[]> {
  const skills = (await sources.skillCatalog?.()) ?? [];

  return skills.filter((skill) => isRecommendableSkill(skill.name));
}

async function loadAgents(store: AgentConfigStore | undefined, agentIds: string[]): Promise<Map<string, AgentDefinition | null>> {
  const found = await Promise.all(agentIds.map(async (agentId) => [agentId, (await store?.get(agentId)) ?? null] as const));

  return new Map(found);
}

function viewOf(target: HumanStepTarget, stepIndex: number, facts: TargetFacts): StepTargetView {
  switch (target.setting) {
    case "pbi.repos":
      return reposView(target, stepIndex, facts);
    case "pbi.skills":
      return skillsView(target, stepIndex, facts);
    case "pbi.branch":
      return branchView(target, stepIndex, facts);
    case "agent.option":
      return optionView(target, stepIndex, facts);
    case "agent.budget":
      return budgetView(target, stepIndex, facts);
    case "page":
      return pageView(target, stepIndex, facts);
  }
}

function unavailable(stepIndex: number, reason: string): UnavailableTargetView {
  return { setting: "unavailable", stepIndex, reason };
}

function missingPbi(adoId: number, stepIndex: number): UnavailableTargetView {
  return unavailable(stepIndex, `PBI-${adoId} is not in this vault.`);
}

function reposView(target: PbiReposTarget, stepIndex: number, facts: TargetFacts): StepTargetView {
  if (!facts.pbis.has(target.adoId)) {
    return missingPbi(target.adoId, stepIndex);
  }

  const current = facts.repos.get(target.adoId) ?? [];
  const kept = current.map((entry) => entry.name).filter((name) => !target.remove.includes(name));
  const added = target.add.filter((name) => !kept.includes(name));

  return { setting: "pbi.repos", stepIndex, adoId: target.adoId, current, proposed: [...kept, ...added], catalog: facts.repoCatalog };
}

function skillsView(target: PbiSkillsTarget, stepIndex: number, facts: TargetFacts): StepTargetView {
  const pbi = facts.pbis.get(target.adoId);

  if (!pbi) {
    return missingPbi(target.adoId, stepIndex);
  }

  const kept = pbi.skills.filter((skill) => !target.remove.includes(skill.name));
  const added = target.add.filter((skill) => !kept.some((other) => other.name === skill.name)).map((skill): PbiSkill => ({ name: skill.name, reason: skill.reason, by: "user" }));

  return { setting: "pbi.skills", stepIndex, adoId: target.adoId, current: pbi.skills, proposed: [...kept, ...added], catalog: facts.skillCatalog };
}

function branchView(target: PbiBranchTarget, stepIndex: number, facts: TargetFacts): StepTargetView {
  const pbi = facts.pbis.get(target.adoId);

  if (!pbi) {
    return missingPbi(target.adoId, stepIndex);
  }

  const current = { branch: pbi.workBranch ?? "", base: pbi.workBaseBranch ?? "" };

  return { setting: "pbi.branch", stepIndex, adoId: target.adoId, isChild: pbi.parentId !== null, current, proposed: { branch: target.branch, base: target.base ?? current.base } };
}

// The agent a step names, or why there is none.
function agentOf(agentId: string, stepIndex: number, facts: TargetFacts): AgentDefinition | UnavailableTargetView {
  if (!facts.hasAgentStore) {
    return unavailable(stepIndex, "Agent settings can't be changed from here.");
  }

  return facts.agents.get(agentId) ?? unavailable(stepIndex, `Agent ${agentId} not found.`);
}

function isUnavailable(found: AgentDefinition | UnavailableTargetView): found is UnavailableTargetView {
  return "setting" in found;
}

function optionView(target: AgentOptionTarget, stepIndex: number, facts: TargetFacts): StepTargetView {
  const agent = agentOf(target.agentId, stepIndex, facts);

  if (isUnavailable(agent)) {
    return agent;
  }

  const spec = agent.optionSpecs.find((candidate) => candidate.key === target.key);

  if (!spec) {
    return unavailable(stepIndex, `${agent.label} has no option ${target.key}.`);
  }

  const stored = agent.options[spec.key];

  return {
    setting: "agent.option",
    stepIndex,
    agentId: agent.id,
    agentLabel: agent.label,
    key: spec.key,
    label: spec.label,
    min: spec.min,
    max: spec.max,
    step: spec.step ?? 1,
    choices: spec.choices ?? null,
    current: typeof stored === "number" ? stored : spec.default ?? spec.min,
    proposed: target.value,
  };
}

function budgetView(target: AgentBudgetTarget, stepIndex: number, facts: TargetFacts): StepTargetView {
  const agent = agentOf(target.agentId, stepIndex, facts);

  if (isUnavailable(agent)) {
    return agent;
  }

  return { setting: "agent.budget", stepIndex, agentId: agent.id, agentLabel: agent.label, current: { ...agent.budgets }, proposed: { perRunUsd: target.perRunUsd, dailyUsd: target.dailyUsd } };
}

function pageView(target: SettingPageTarget, stepIndex: number, facts: TargetFacts): StepTargetView {
  const agentLabel = target.agentId ? facts.agents.get(target.agentId)?.label ?? null : null;

  return { setting: "page", stepIndex, page: target.page, agentId: target.agentId, agentLabel, adoId: target.adoId };
}
