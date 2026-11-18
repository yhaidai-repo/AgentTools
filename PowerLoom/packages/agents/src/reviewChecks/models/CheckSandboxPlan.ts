/** What a review's check sandbox is made of. */
export interface CheckSandboxPlan {
  /** The repo's folder name: what the sandbox, the cache and the vault's repo setup call it. */
  folder: string;
  /** The PR's head tree on the runner. */
  headPath: string;
  /** The merge-base tree on the runner, at `<baseParent>/<folder>`: the restore reads the repo from there, next to its siblings. */
  baseParent: string;
  basePath: string;
}
