/** Uncommitted edits as a commit on `base`, or `base` itself when there were none; `leftOut` names the edited files kept out (secrets), which keep their committed version. */
export interface WorktreeSnapshot {
  sha: string;
  base: string;
  leftOut: string[];
}
