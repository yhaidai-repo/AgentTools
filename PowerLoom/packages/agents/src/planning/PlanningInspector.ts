/** Runs GSD's `planning inspect` for a worktree (a folder of the run's runner) and returns what it prints, parsed. GSD's tool is a file of the worktree, which a run can write: it must never run where the runner's secrets are. */
export type PlanningInspector = (worktree: string) => Promise<unknown>;
