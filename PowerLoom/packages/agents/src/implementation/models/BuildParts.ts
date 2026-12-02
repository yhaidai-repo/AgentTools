import type { BuildDeviation, BuildPlan, OpenUatItem, PhaseVerification } from "@powerloom/db";

// What a mode's reader found of the build in the worktree's files and git, before the run's place and the agent's own
// words are added.
export interface BuildParts {
  plans: BuildPlan[];
  deviations: BuildDeviation[];
  verification: PhaseVerification[];
  uat: OpenUatItem[];
}
