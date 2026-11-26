import { worktreeFolderName } from "@agenttools/runtime";
import { access } from "node:fs/promises";
import { basename, join } from "node:path";
import type { AgentDeps } from "../models/AgentDeps";
import type { WorktreeLeases } from "../WorktreeLeases";
import type { BranchSourceRequest } from "./models/BranchSourceRequest";
import type { BranchSource } from "./models/BranchSource";
import { snapshotNotes } from "./snapshotNotes";
import { SNAPSHOT_SCREEN } from "./snapshotScreen";

type Deps = Pick<AgentDeps, "repoCache" | "repoCacheRoot" | "worktreeLeases">;

// The runner's layout of the branches' worktrees (WorkspaceResolver): `<cache root>/.worktrees/<vault>/<repo>/<branch folder>`.
const WORKTREES = ".worktrees";

/** Where the runner keeps the repo's worktree of a branch. */
export function runnerWorktreePath(deps: Pick<AgentDeps, "repoCache" | "repoCacheRoot">, repo: string, branch: string): string {
  return join(deps.repoCacheRoot, WORKTREES, basename(deps.repoCache.root), repo, worktreeFolderName(branch));
}

/** PowerLoom's copy of the branch at `commit`, with the uncommitted edits of its worktree on top when the worktree is at that commit: made under the worktree's lease,
 *  so no run writes it meanwhile (a run that holds it leaves the edits out, with a note). No worktree, or no edit: the commit as it is. */
export async function withRunnerWorktreeEdits(deps: Deps, request: BranchSourceRequest, commit: string): Promise<BranchSource> {
  const path = runnerWorktreePath(deps, request.repo.name, request.branch);
  const isThere = await access(join(path, ".git")).then(() => true, () => false);

  if (!isThere) {
    return { kind: "runner", commit, notes: [] };
  }

  if (!deps.worktreeLeases) {
    return { kind: "runner", commit, notes: [`Uncommitted edits in PowerLoom's worktree of ${request.branch} are not read here: this process can't keep runs out of it.`] };
  }

  return leasedSnapshot(deps, deps.worktreeLeases, request, path, commit);
}

async function leasedSnapshot(deps: Deps, leases: WorktreeLeases, request: BranchSourceRequest, path: string, commit: string): Promise<BranchSource> {
  const owner = `${request.owner}:snapshot:${path}`;
  const lease = await leases.acquire({ path, repo: request.repo.name, branch: request.branch }, owner, { waitMs: 0 });

  if (!lease.ok) {
    return { kind: "runner", commit, notes: [`Uncommitted edits in PowerLoom's worktree of ${request.branch} are not read: ${lease.reason}`] };
  }

  try {
    return await snapshotAt(deps, request, path, commit);
  } catch (error) {
    return { kind: "runner", commit, notes: [`Uncommitted edits in PowerLoom's worktree of ${request.branch} could not be read: ${(error as Error).message.split("\n")[0]}`] };
  } finally {
    leases.release(owner);
  }
}

// Edits on another commit than the one read (the remote's copy is newer) would not belong to it: they are left out.
async function snapshotAt(deps: Deps, request: BranchSourceRequest, path: string, commit: string): Promise<BranchSource> {
  const snapshot = await deps.repoCache.snapshots.ofWorktree(path, SNAPSHOT_SCREEN);

  if (snapshot.base !== commit) {
    return { kind: "runner", commit, notes: snapshot.sha === snapshot.base ? [] : [`Uncommitted edits in PowerLoom's worktree of ${request.branch} sit on an older commit than the one read; they are left out.`] };
  }

  return { kind: "runner", commit: snapshot.sha, notes: snapshotNotes(`PowerLoom's worktree of ${request.branch}`, snapshot) };
}
