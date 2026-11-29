import type { AgentDefinition } from "@agenttools/config";
import { matchingCodeRules, renderCodeRules, type CodeRule, type CodeRuleFile } from "@powerloom/core";
import type { PlanContent } from "@powerloom/db";
import type { AgentDeps } from "../models/AgentDeps";
import type { CatalogRepoRef } from "../repos/agentRepos";
import type { RunCodeRules } from "./models/RunCodeRules";
import { READ_CODE_RULES_INTEGRATION } from "./readCodeRulesIntegration";
import { readDocsCodeRules } from "./readDocsCodeRules";

export const NO_CODE_RULES: RunCodeRules = { matched: "", unmatched: [], all: "", problem: null };

/** The files the plan's tasks name; none for work without a plan yet. */
export function plannedFilesOf(latest: { plan: PlanContent } | null): string[] {
  const files = latest?.plan.plans.flatMap((plan) => plan.tasks.flatMap((task) => task.files)) ?? [];

  return [...new Set(files)];
}

// The active rules the run's codeRules_read answers with, for GSD's sub-agents, which don't have that tool. An agent
// whose Config doesn't grant the rules passes none on, and a note that can't be read doesn't stop the run.
export async function loadRunCodeRules(deps: Pick<AgentDeps, "docsRoot" | "docsVault">, agent: Pick<AgentDefinition, "capabilities">, repo: Pick<CatalogRepoRef, "name" | "catalogName">, plannedFiles: string[]): Promise<RunCodeRules> {
  if (agent.capabilities.integrations?.[READ_CODE_RULES_INTEGRATION] !== true) {
    return NO_CODE_RULES;
  }

  const name = repo.catalogName ?? repo.name;

  try {
    return scopedTo(await readDocsCodeRules(deps, name), plannedFiles);
  } catch (error) {
    const problem = `The code rules of ${name} could not be read, so GSD's sub-agents got none: ${error instanceof Error ? error.message : String(error)}`;

    console.warn(problem);

    return { ...NO_CODE_RULES, problem };
  }
}

// The path match of codeRules_read drops a rule whose "Applies to" names no folder or language ("methods a change adds"),
// so a rule it leaves out is still listed by its instruction, never dropped silently.
function scopedTo(files: CodeRuleFile[], plannedFiles: string[]): RunCodeRules {
  const isMatched = (rule: CodeRule) => plannedFiles.length === 0 || plannedFiles.some((path) => matchingCodeRules([rule], { path }).length > 0);
  const matched = files.map((file) => ({ ...file, rules: file.rules.filter(isMatched) }));
  const unmatched = files.flatMap((file) => file.rules).filter((rule) => rule.active && !isMatched(rule)).map(indexLine);

  return { matched: renderCodeRules(matched), unmatched, all: unmatched.length > 0 ? renderCodeRules(files) : "", problem: null };
}

function indexLine(rule: CodeRule): string {
  return `- ${rule.id} ${rule.title} (applies to: ${rule.appliesTo || "not said"})`;
}
