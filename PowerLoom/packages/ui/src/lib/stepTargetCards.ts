import type { HumanStepTarget } from "@powerloom/core/src/models/HumanStepTarget";
import type { HumanTaskStep } from "@powerloom/core/src/models/HumanTaskStep";
import type { SettingPageTarget } from "@powerloom/core/src/models/SettingPageTarget";
import type { StepTargetView } from "@powerloom/core/src/models/StepTargetView";
import { settingPageLabel } from "@powerloom/core/src/stepTargets/settingPageLabel";
import type { StepTargetCard } from "../models/StepTargetCard";
import type { TaskHrefs } from "../models/TaskHrefs";

// The cards a task's controls are drawn from, one per step: null for a step without a target.
export function stepTargetCards(steps: HumanTaskStep[], views: (StepTargetView | null)[], hrefs: TaskHrefs): (StepTargetCard | null)[] {
  return steps.map((step, index) => cardOf(step.target ?? null, views[index] ?? null, hrefs));
}

function cardOf(target: HumanStepTarget | null, view: StepTargetView | null, hrefs: TaskHrefs): StepTargetCard | null {
  if (!target || !view) {
    return null;
  }

  const page = pageOf(target);
  const label = settingPageLabel({ ...page, agentId: agentNameOf(view) ?? page.agentId });

  return { view, title: titleOf(view, label), link: { href: hrefs.settingPage(page), label } };
}

// The page that changes the same thing as the step's control.
function pageOf(target: HumanStepTarget): SettingPageTarget {
  switch (target.setting) {
    case "pbi.repos":
      return { setting: "page", page: "pbi-repos", adoId: target.adoId };
    case "pbi.skills":
      return { setting: "page", page: "pbi-skills", adoId: target.adoId };
    case "pbi.branch":
      return { setting: "page", page: "pbi-branch", adoId: target.adoId };
    case "agent.option":
    case "agent.budget":
      return { setting: "page", page: "agent-config", agentId: target.agentId };
    case "page":
      return target;
  }
}

// An agent page is named by the agent's name, not its id.
function agentNameOf(view: StepTargetView): string | null {
  return "agentLabel" in view ? view.agentLabel : null;
}

function titleOf(view: StepTargetView, pageLabel: string): string {
  switch (view.setting) {
    case "pbi.repos":
      return `PBI-${view.adoId} repos`;
    case "pbi.skills":
      return `PBI-${view.adoId} skills`;
    case "pbi.branch":
      return `PBI-${view.adoId} work branch`;
    case "agent.option":
      return `${view.agentLabel} · ${view.label}`;
    case "agent.budget":
      return `${view.agentLabel} budgets`;
    case "page":
    case "unavailable":
      return pageLabel;
  }
}
