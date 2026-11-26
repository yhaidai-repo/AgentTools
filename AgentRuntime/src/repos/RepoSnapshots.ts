import { join } from "node:path";
import type { GitRunner } from "../models/GitRunner";
import type { PcWorkTree } from "../models/PcWorkTree";
import type { RepoRef } from "../models/RepoRef";
import type { SnapshotScreen } from "../models/SnapshotScreen";
import type { WorktreeSnapshot } from "../models/WorktreeSnapshot";
import { NO_LAZY_FETCH } from "./noLazyFetch";
import { fetchPcBranch } from "./pcBranchFetch";
import { snapshotWorkTree } from "./worktreeSnapshot";

type Git = (args: string[], cwd: string) => Promise<string>;

// Uncommitted edits made into commits of a repo cache's clones, for a review or a build to read like a branch. The caller holds the repo (RepoCache.acquire) meanwhile.
export class RepoSnapshots {
  constructor(
    private readonly root: string,
    private readonly git: Git,
    private readonly guardedGit: GitRunner,
  ) {}

  /** The uncommitted edits of a worktree of the cache as a commit on its HEAD. Keep runs out of the worktree (its lease) meanwhile. */
  async ofWorktree(path: string, screen: SnapshotScreen): Promise<WorktreeSnapshot> {
    const base = (await this.git(["rev-parse", "HEAD"], path)).trim();

    return snapshotWorkTree(this.guardedGit, { cwd: path, workTree: path, base, config: [], env: NO_LAZY_FETCH }, screen);
  }

  /** A branch of a person's checkout, fetched from its git dir under the repos mount (read-only) into the repo's clone; returns its commit. */
  fetchPcBranch(repo: RepoRef, gitDir: string, branch: string): Promise<string> {
    return fetchPcBranch(this.git, this.clonePath(repo), gitDir, branch);
  }

  /** A person's checkout's uncommitted edits as a commit of the repo's clone on `base` (its HEAD, fetched first): the clone's git dir and a temp index, the person's files only read. */
  ofPcCheckout(repo: RepoRef, checkout: PcWorkTree, base: string, screen: SnapshotScreen): Promise<WorktreeSnapshot> {
    const cwd = this.clonePath(repo);
    const lineEndings = checkout.autocrlf ? [`core.autocrlf=${checkout.autocrlf}`] : [];
    const config = [`core.excludesFile=${checkout.excludesFile}`, ...lineEndings];

    return snapshotWorkTree(this.guardedGit, { cwd, workTree: checkout.workTree, base, config, env: { ...NO_LAZY_FETCH, GIT_DIR: join(cwd, ".git"), GIT_WORK_TREE: checkout.workTree } }, screen);
  }

  /** Whether `ancestor` is `descendant` or one of its ancestors in the repo's clone (both fetched); a failure other than "no" throws. Picks the newer of two sources. */
  isAncestor(repo: RepoRef, ancestor: string, descendant: string): Promise<boolean> {
    return this.git(["merge-base", "--is-ancestor", ancestor, descendant], this.clonePath(repo)).then(() => true, notAncestor);
  }

  private clonePath(repo: RepoRef): string {
    return join(this.root, repo.name);
  }
}

// merge-base --is-ancestor exits with 1 when it is not an ancestor; any other failure is a real one.
function notAncestor(error: unknown): boolean {
  if (String(error).includes("exit code 1:")) {
    return false;
  }

  throw error;
}
