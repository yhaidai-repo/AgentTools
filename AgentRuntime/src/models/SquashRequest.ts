/** What squashBranch folds: the commits a run made on the worktree's `branch` after `since` (the branch's tip when the run started) into one commit
 *  with `message`. */
export interface SquashRequest {
  branch: string;
  since: string;
  /** `#<id> <summary>` (handOverCommitMessage). */
  message: string;
}
