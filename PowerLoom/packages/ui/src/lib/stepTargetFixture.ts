import type { HumanTaskStep } from "@powerloom/core/src/models/HumanTaskStep";
import type { StepTargetView } from "@powerloom/core/src/models/StepTargetView";
import type { StepTargetActions } from "../models/StepTargetActions";
import type { TaskHrefs } from "../models/TaskHrefs";

// The FX-286 task: add MobileApi to PBI-39657's repos, raise Agent tasks per PBI of Better Refinement to 25.
export const REPOS_VIEW: StepTargetView = {
  setting: "pbi.repos",
  stepIndex: 0,
  adoId: 39657,
  current: [{ name: "Api", source: "user-confirmed", questionId: null }, { name: "Web", source: "user-confirmed", questionId: null }],
  proposed: ["Api", "Web", "MobileApi"],
  catalog: ["Api", "MobileApi", "Web"],
};

export const OPTION_VIEW: StepTargetView = { setting: "agent.option", stepIndex: 1, agentId: "better-refinement", agentLabel: "Better Refinement", key: "maxTasksPerPbi", label: "Agent tasks per PBI", min: 1, max: 100, step: 1, choices: null, current: 15, proposed: 25 };

export const STEPS: HumanTaskStep[] = [
  { action: "Add MobileApi", source: "powerloom", resource: "PBI-39657", query: null, timeRange: null, reportBack: "Done", target: { setting: "pbi.repos", adoId: 39657, add: ["MobileApi"], remove: [] } },
  { action: "Raise the cap", source: "powerloom", resource: "Better Refinement", query: null, timeRange: null, reportBack: "Done", target: { setting: "agent.option", agentId: "better-refinement", key: "maxTasksPerPbi", value: 25 } },
];

export const HREFS = {
  settingPage: (target: { page: string; adoId?: number; agentId?: string }) => `/go/${target.page}/${target.adoId ?? target.agentId ?? ""}`,
  pbi: (adoId: number) => `/pbis/${adoId}`,
  pbiResult: (adoId: number, kind: string) => `/results/${kind}/PBI-${adoId}`,
} as unknown as TaskHrefs;

const noAction = async () => ({ ok: true, message: "" });

export const ACTIONS: StepTargetActions = { saveRepos: noAction, saveSkills: noAction, saveBranch: noAction, saveAgentOption: noAction, saveAgentBudget: noAction };
