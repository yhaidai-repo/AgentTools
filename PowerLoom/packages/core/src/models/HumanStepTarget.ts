import type { AgentBudgetTarget } from "./AgentBudgetTarget";
import type { AgentOptionTarget } from "./AgentOptionTarget";
import type { PbiBranchTarget } from "./PbiBranchTarget";
import type { PbiReposTarget } from "./PbiReposTarget";
import type { PbiSkillsTarget } from "./PbiSkillsTarget";
import type { SettingPageTarget } from "./SettingPageTarget";

// The PowerLoom change a human task step asks a person to make; `setting` says which.
export type HumanStepTarget = PbiReposTarget | PbiSkillsTarget | PbiBranchTarget | AgentOptionTarget | AgentBudgetTarget | SettingPageTarget;
