import type { BuildCommit } from "@powerloom/db";
import type { PlanningFolder } from "../../planning/models/PlanningFolder";

// Where write_implementation reads the build from: the worktree's .planning/ folder and its git history.
export interface BuildSource {
  planning: PlanningFolder;
  /** The commits on the branch since the remote's `base`, oldest first. */
  commits(base: string): Promise<BuildCommit[]>;
  head(): Promise<string | null>;
  /** The agent working files (.planning, .claude, ...) the branch's commits since `base` add to the tree. */
  agentFilesAdded(base: string): Promise<string[]>;
  /** The files the branch's commits since `base` touch, for a trivial build that leaves no GSD files; a source without it can't read one. */
  filesChanged?(base: string): Promise<string[]>;
}
