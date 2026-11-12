import type { RepoRef, RunImportOutcome } from "@agenttools/runtime";

/** What the runner needs of the repo cache to take a run's branch back. */
export interface RunBranchImport {
  importRunBranch(repo: RepoRef, runId: string, bundleFile: string): Promise<RunImportOutcome>;
}
