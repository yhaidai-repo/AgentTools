import type { FormAction } from "./FormAction";

// The app's server actions behind the controls of a person's task whose steps change PowerLoom settings (each app runs
// them as the same commands as its other pages).
export interface StepTargetActions {
  /** A PBI's repos, from the PBI page's handler. */
  saveRepos: FormAction;
  /** A PBI's skills. */
  saveSkills: FormAction;
  /** A PBI's work branch. */
  saveBranch: FormAction;
  /** One option of an agent, only a person and only the one the task's step names. */
  saveAgentOption: FormAction;
  /** An agent's budgets, likewise. */
  saveAgentBudget: FormAction;
}
