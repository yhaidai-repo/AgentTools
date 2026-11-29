import type { WrittenFile } from "./WrittenFile";

// The projects a run's worktree has that the repo's unchanged copy lacks, as a restore gets them.
export interface NewProjects {
  /** Their stand-in project files, by path from the repo's root. */
  files: WrittenFile[];
  /** What the agent should know: how they are restored, and which are not. */
  notes: string[];
}
