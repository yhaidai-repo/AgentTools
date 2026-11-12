/** One path a commit changes, as `git log --raw` names it. */
export interface ChangedPath {
  path: string;
  /** The mode the path has after the commit (`000000` when it is deleted). */
  mode: string;
  sha: string;
}
