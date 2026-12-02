/** The files the run's own commits since `baseCommit` touch, one per line as `git log --name-only` prints them. */
export type RunCommitFiles = (baseCommit: string) => Promise<string>;
