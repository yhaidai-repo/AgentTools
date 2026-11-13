import { rm } from "node:fs/promises";
import { brokenControlPaths, ensureControlFolders, prepareSandboxOwnership, removeBrokenControlFolders } from "@agenttools/runtime";
import type { WorktreeSandboxPrep } from "./models/WorktreeSandboxPrep";

const POINTER_FILE = ".git";

// A control folder (.claude, .codex) or the `.git` pointer that is a link, the wrong kind of entry or not root's would be mounted
// into the sandbox as the agent left it: Docker follows a link inside the volume, and the CLI would read the agent's settings. A
// broken folder is removed and made again; a broken pointer means the worktree itself is made again from its branch.
export class SandboxWorktreePrep implements WorktreeSandboxPrep {
  async repair(worktree: string): Promise<void> {
    const broken = await brokenControlPaths(worktree);

    if (broken.includes(POINTER_FILE)) {
      await rm(worktree, { recursive: true, force: true });

      return;
    }

    await removeBrokenControlFolders(worktree, broken);
  }

  async prepare(worktree: string): Promise<void> {
    await ensureControlFolders(worktree);
    await prepareSandboxOwnership(worktree);
  }
}
