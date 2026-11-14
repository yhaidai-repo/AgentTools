import type { RepoRef, RunImportOutcome } from "@agenttools/runtime";

/** Takes the run's branch from its sandbox's git dir into the shared clone when the run's agent has ended; null when the branch has no new commit. */
export type RunBranchHandOver = (run: { repo: RepoRef; runId: string; branch: string; base: string; worktree: string; runRepo: string; objectsDir: string }) => Promise<RunImportOutcome | null>;
