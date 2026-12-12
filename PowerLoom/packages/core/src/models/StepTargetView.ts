import type { AgentBudgetTargetView } from "./AgentBudgetTargetView";
import type { AgentOptionTargetView } from "./AgentOptionTargetView";
import type { PbiBranchTargetView } from "./PbiBranchTargetView";
import type { PbiReposTargetView } from "./PbiReposTargetView";
import type { PbiSkillsTargetView } from "./PbiSkillsTargetView";
import type { SettingPageTargetView } from "./SettingPageTargetView";
import type { UnavailableTargetView } from "./UnavailableTargetView";

// A step's target as a task's page shows it, with the current values the control starts from.
export type StepTargetView = PbiReposTargetView | PbiSkillsTargetView | PbiBranchTargetView | AgentOptionTargetView | AgentBudgetTargetView | SettingPageTargetView | UnavailableTargetView;
