import type { BuildCommands, PhasePlan, PlanMode } from "@powerloom/db";

// Where the build happened: the repo, the PBI branch and its base, the run's worktree, the plan version it executed and
// the repo's configured commands.
export interface BuildPlace {
  repo: string;
  branch: string;
  baseBranch: string;
  worktree: string;
  planVersion: number;
  commands: BuildCommands;
  rulesProblem?: string | null;
  /** The approved plan's mode and plans (KI-039): the build is read the way its mode builds. Missing is a large plan. */
  plan?: { mode?: PlanMode; plans: PhasePlan[] };
}
