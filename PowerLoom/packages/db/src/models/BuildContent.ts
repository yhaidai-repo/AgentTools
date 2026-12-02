import type { BuildCheckpoint } from "./BuildCheckpoint";
import type { BuildChecks } from "./BuildChecks";
import type { BuildCommands } from "./BuildCommands";
import type { BuildCommit } from "./BuildCommit";
import type { BuildDeviation } from "./BuildDeviation";
import type { BuildHandOver } from "./BuildHandOver";
import type { BuildPlan } from "./BuildPlan";
import type { OpenUatItem } from "./OpenUatItem";
import type { PhaseVerification } from "./PhaseVerification";
import type { PlanMode } from "./PlanMode";

// A PBI's implementation as write_implementation read it from the worktree's .planning/ folder and git: where the branch
// is, how far each plan got, its commits, deviations and checkpoints, the verification matrix, the open UAT items and the
// hand-over. The agent adds only the summary, the checkpoints it settled and the verdict.
export interface BuildContent {
  summary: string;
  planVersion: number | null;
  repo: string;
  branch: string;
  baseBranch: string;
  worktree: string;
  headSha: string | null;
  commands: BuildCommands;
  /** Missing on builds saved before PowerLoom recorded the sandbox's builds and tests (2026-10-29). */
  checks?: BuildChecks;
  plans: BuildPlan[];
  commits: BuildCommit[];
  deviations: BuildDeviation[];
  checkpoints: BuildCheckpoint[];
  verification: PhaseVerification[];
  uat: OpenUatItem[];
  handOver: BuildHandOver;
  /** The plan's mode the build followed; missing on builds saved before modes (KI-039). */
  mode?: PlanMode;
}
