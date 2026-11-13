import type { RepoRef, RunRepoRecord } from "@agenttools/runtime";
import { runOwnerPrefix } from "../devHubTools";
import { handOverRunBranch } from "./handOverRunBranch";
import type { RunBranchImport } from "./models/RunBranchImport";
import type { SandboxAccess } from "./models/SandboxAccess";
import { RunSandboxHandle } from "./RunSandboxHandle";

const IMPORT_SANDBOX_MINUTES = 20;

/** After a crash: a throwaway sandbox of the vault's image, with the run's worktree and git dir mounted read-only, makes the bundle of a run that was cut
 *  off, and the runner takes the branch as for a run that ended. The runner never runs git in the run's git dir itself. */
export async function handOverLeftoverRun(cache: RunBranchImport, access: SandboxAccess, record: RunRepoRecord, repo: RepoRef): Promise<boolean> {
  const slot = { current: { repo: record.repo, path: record.worktree, runRepo: record.runRepo, objectsDir: record.objectsDir, readOnly: true }, last: null };
  const handle = new RunSandboxHandle(access, slot);

  handle.identify({ owner: `${runOwnerPrefix()}import-${record.runId}`, ttlMinutes: IMPORT_SANDBOX_MINUTES });

  try {
    return (await handOverRunBranch(cache, handle, { repo, runId: record.runId, branch: record.branch, base: record.base, worktree: record.worktree })) !== null;
  } finally {
    await handle.remove();
  }
}
