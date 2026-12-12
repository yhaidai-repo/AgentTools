import type { AgentBudgetTarget } from "../models/AgentBudgetTarget";
import type { HumanStepTarget } from "../models/HumanStepTarget";
import type { PbiBranchTarget } from "../models/PbiBranchTarget";
import { settingPageLabel } from "./settingPageLabel";

// What a step changes, in one line, for a task's body and a person's list of steps.
export function stepTargetSummary(target: HumanStepTarget): string {
  switch (target.setting) {
    case "pbi.repos":
      return `PBI-${target.adoId} repos: ${changes(target.add, target.remove)}`;
    case "pbi.skills":
      return `PBI-${target.adoId} skills: ${changes(target.add.map((skill) => skill.name), target.remove)}`;
    case "pbi.branch":
      return branchSummary(target);
    case "agent.option":
      return `${target.agentId} option ${target.key} → ${target.value}`;
    case "agent.budget":
      return budgetSummary(target);
    case "page":
      return `open ${settingPageLabel(target)}`;
  }
}

function changes(add: string[], remove: string[]): string {
  return [add.length > 0 ? `add ${add.join(", ")}` : null, remove.length > 0 ? `remove ${remove.join(", ")}` : null].filter((part) => part !== null).join("; ");
}

function branchSummary(target: PbiBranchTarget): string {
  return `PBI-${target.adoId} work branch → ${target.branch}${target.base ? ` from ${target.base}` : ""}`;
}

function budgetSummary(target: AgentBudgetTarget): string {
  const parts = [target.perRunUsd === null ? null : `$${target.perRunUsd} per run`, target.dailyUsd === null ? null : `$${target.dailyUsd} per day`];

  return `${target.agentId} budget → ${parts.filter((part) => part !== null).join(", ")}`;
}
