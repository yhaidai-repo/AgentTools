import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunImportOutcome } from "@agenttools/runtime";
import type { RunBranchImport } from "./models/RunBranchImport";
import type { RunToHandOver } from "./models/RunToHandOver";
import type { SandboxAccess } from "./models/SandboxAccess";
import { RunBundler } from "./RunBundler";
import { inThrowawaySandbox } from "./throwawaySandbox";

/** When the run's agent has ended: a throwaway sandbox that has the run's worktree, git dir and the object store all mounted read-only makes the bundle of the
 *  run's commits, the runner verifies it and takes the run's branch into the shared clone. Null when the branch has no new commit. It is always a sandbox of its
 *  own, never the run's: that one was ended with the run's processes (RunSandboxHandle.quiesce), and whatever the agent left in it, its profile included, is not
 *  trusted to answer for a command of the runner's. The runner still never runs git in the run's git dir. Throws when the host has no sandbox service. */
export async function handOverRunBranch(cache: RunBranchImport, access: SandboxAccess | null, run: RunToHandOver): Promise<RunImportOutcome | null> {
  if (access === null) {
    throw new Error("The host has no sandbox service (SANDBOX_URL, SANDBOX_TOKEN): nothing can make the bundle of the run's branch. Its git dir is kept.");
  }

  const folder = await mkdtemp(join(tmpdir(), "run-bundle-"));
  const file = join(folder, "run.bundle");

  try {
    const isMade = await inThrowawaySandbox(access, run, (handle) => new RunBundler(handle).make(run.branch, run.base, run.worktree, run.runRepo, file));

    return isMade ? await cache.importRunBranch(run.repo, run.runId, file) : null;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
