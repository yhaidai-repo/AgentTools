import type { StepTargetActions } from "@powerloom/ui";
import { saveBranch, saveRepos, saveSkills } from "@/app/pbis/[adoId]/actions";
import { saveAgentBudget, saveAgentOption } from "@/app/tasks/actions";

// The actions behind the controls of a person's task that changes PowerLoom settings: the PBI page's own handlers and the agent ones.
export const STEP_TARGET_ACTIONS: StepTargetActions = { saveRepos, saveSkills, saveBranch, saveAgentOption, saveAgentBudget };
