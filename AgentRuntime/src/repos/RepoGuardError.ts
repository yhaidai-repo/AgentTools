/** The runner's git refused a folder because it can not tell it is one of the cache's own: a `.git` that leads elsewhere, or a
 *  config the runner did not write. Not a reason to rebuild the folder: whatever an agent left there is kept as it is. */
export class RepoGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RepoGuardError";
  }
}
