import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RepoRef, RunImportOutcome } from "@agenttools/runtime";
import type { RunBranchImport } from "./models/RunBranchImport";
import { RunBundler } from "./RunBundler";
import type { RunSandboxHandle } from "./RunSandboxHandle";

/** When the run's agent has ended: the sandbox makes the bundle of the run's commits, the runner verifies it and takes the run's branch into the
 *  shared clone. Null when the branch has no new commit. */
export async function handOverRunBranch(cache: RunBranchImport, handle: RunSandboxHandle, run: { repo: RepoRef; runId: string; branch: string; base: string; worktree: string }): Promise<RunImportOutcome | null> {
  const folder = await mkdtemp(join(tmpdir(), "run-bundle-"));

  try {
    const isMade = await new RunBundler(handle).make(run.branch, run.base, run.worktree, join(folder, "run.bundle"));

    return isMade ? await cache.importRunBranch(run.repo, run.runId, join(folder, "run.bundle")) : null;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
