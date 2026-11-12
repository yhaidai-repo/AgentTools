/** The runner refused to read or write a path in a worktree: a symbolic link, or something that is not the plain file or folder it expects. */
export class WorktreeFsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorktreeFsError";
  }
}
