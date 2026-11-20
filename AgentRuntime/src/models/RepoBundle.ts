/** A git bundle of a local branch's commits since its merge base with a remote branch, in a temp file the owner removes with `dispose`. */
export interface RepoBundle {
  file: string;
  /** The commit the bundle starts after: the merge base with the remote branch; a repo that has it can take the bundle. */
  base: string;
  /** The branch's commit the bundle ends at. */
  sha: string;
  bytes: number;
  dispose(): Promise<void>;
}
