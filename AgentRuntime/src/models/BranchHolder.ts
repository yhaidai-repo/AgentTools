/** Whether a branch of the repo belongs to someone else for now: another live run holds its worktree (a lease), or a person holds it (a locked worktree). */
export type BranchHolder = (branch: string) => Promise<boolean>;
