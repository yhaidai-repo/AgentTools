import { runOwnerPrefix } from "../devHubTools";
import type { SandboxAccess } from "./models/SandboxAccess";
import type { RunToHandOver } from "./models/RunToHandOver";
import { RunSandboxHandle } from "./RunSandboxHandle";

const IMPORT_SANDBOX_MINUTES = 20;

/** Runs `action` with a throwaway sandbox of the vault's image that has the run's worktree, git dir and the object store all mounted read-only, and removes
 *  it afterwards, whatever happened. It can read what the run left and make a bundle; it cannot change any of it. */
export async function inThrowawaySandbox<T>(access: SandboxAccess, run: RunToHandOver, action: (handle: RunSandboxHandle) => Promise<T>): Promise<T> {
  const slot = { current: { repo: run.repo.name, path: run.worktree, runRepo: run.runRepo, objectsDir: run.objectsDir, readOnly: true }, last: null };
  const handle = new RunSandboxHandle(access, slot);

  handle.identify({ owner: `${runOwnerPrefix()}import-${run.runId}`, ttlMinutes: IMPORT_SANDBOX_MINUTES });

  try {
    return await action(handle);
  } finally {
    await handle.remove();
  }
}
