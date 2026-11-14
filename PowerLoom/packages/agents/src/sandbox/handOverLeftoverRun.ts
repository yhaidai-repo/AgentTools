import type { RepoRef, RunRepoRecord } from "@agenttools/runtime";
import { handOverRunBranch } from "./handOverRunBranch";
import type { RunBranchImport } from "./models/RunBranchImport";
import type { SandboxAccess } from "./models/SandboxAccess";

/** The branch of a run that is not in the shared clone yet (a crash cut it off, or its hand-over failed), taken from its recorded git dir the way a run that ended
 *  is: through a throwaway sandbox, then the same checks. */
export async function handOverLeftoverRun(cache: RunBranchImport, access: SandboxAccess, record: RunRepoRecord, repo: RepoRef): Promise<boolean> {
  const run = { repo, runId: record.runId, branch: record.branch, base: record.base, worktree: record.worktree, runRepo: record.runRepo, objectsDir: record.objectsDir };

  return (await handOverRunBranch(cache, access, run)) !== null;
}
