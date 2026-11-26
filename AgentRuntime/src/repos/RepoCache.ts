import { access } from "node:fs/promises";
import { join } from "node:path";
import type { PullRequestCheckout } from "../models/PullRequestCheckout";
import type { PullRequestRef } from "../models/PullRequestRef";
import type { RepoCacheOptions } from "../models/RepoCacheOptions";
import type { RepoProgress } from "../models/RepoProgress";
import type { RepoRef } from "../models/RepoRef";
import type { RepoRefReader } from "../models/RepoRefReader";
import type { WorktreeGitDirs } from "../models/WorktreeGitDirs";
import { GitRefReader } from "./GitRefReader";
import { agentFilesOnBranch, agentFilesStaged } from "./agentFilesAdded";
import { agentFilesRefusal, branchFilesRefusal } from "./agentWorkingFiles";
import { excludeAgentFiles } from "./excludeAgentFiles";
import { git } from "./git";
import { CommitRefusedError } from "./CommitRefusedError";
import { CommonConfigGuard } from "./CommonConfigGuard";
import { ForeignRefGuard } from "./ForeignRefGuard";
import { RunRepos } from "./RunRepos";
import type { HeldWorktree } from "../models/HeldWorktree";
import { listHeldWorktrees, unsavedWorkOf } from "./heldWorktrees";
// A partial clone fetches a missing object from its remote on its own; the runner's git on a worktree the agent writes, and on the bundle it imports,
// must not (a tree may name any object).
const NO_LAZY_FETCH = { GIT_NO_LAZY_FETCH: "1" };
import { agentControlChanges } from "./agentControlChanges";
import type { BaseFileRead } from "../models/BaseFileRead";
import type { GitRunner } from "../models/GitRunner";
import type { OpenedRunRepo } from "../models/OpenedRunRepo";
import type { RunImportOutcome } from "../models/RunImportOutcome";
import type { RunRepoRecord } from "../models/RunRepoRecord";
import { readAdminText } from "./gitAdminFile";
import type { BranchHolder } from "../models/BranchHolder";
import type { BranchHolderFor } from "../models/BranchHolderFor";
import { lockRepoControlFiles } from "./controlFiles";
import { guardRepos } from "./repoGuards";
import { RepoGuardError } from "./RepoGuardError";
import { StaleWorktreeError } from "./StaleWorktreeError";
import { removeCheckoutFolder, removeFolder } from "./removeFolder";
import { checkoutBranchHead } from "./branchHeadCheckout";
import { pendingImportMessage, pendingRecordsOf } from "./pendingRunImport";
import type { BranchHeadSource } from "../models/BranchHeadSource";
import type { RepoBundle } from "../models/RepoBundle";
import { bundleBranchOf, buildFileChangesOf } from "./branchExport";

// One checkout per repo, cloned once and refreshed at most every `refreshMinutes`.
// A repo in use by a run is never refreshed under it; read-only agents share the checkout.
export class RepoCache {
  private readonly lastFetch = new Map<string, number>();
  private readonly inUse = new Map<string, number>();
  private readonly defaultBranches = new Map<string, string>();

  /** Other branches and commits of the cached repos, fetched on demand (the repo tools' `ref`). */
  readonly refs: RepoRefReader;

  private readonly config: CommonConfigGuard;
  private readonly foreignRefs: ForeignRefGuard;
  private readonly runRepos: RunRepos;
  private readonly guardedGit: GitRunner;

  constructor(private readonly options: RepoCacheOptions) {
    this.config = new CommonConfigGuard(options.root, join(options.root, ".config-snapshots"));
    guardRepos(this.config);
    this.foreignRefs = new ForeignRefGuard(options.root, (args, cwd) => this.git(args, cwd));
    this.guardedGit = (args, cwd, config, env) => git(args, cwd, config, (options.gitTimeoutMinutes ?? 15) * 60_000, { ...NO_LAZY_FETCH, ...env });
    this.runRepos = new RunRepos(options.root, this.guardedGit);
    this.refs = new GitRefReader(options.root, (args, cwd) => this.git(args, cwd, true), { pendingImport: (repo, branch) => this.pendingImportMessageOf(repo, branch), defaultBranch: (repo) => this.defaultBranches.get(repo) });
  }

  /** The folder the checkouts are in: `<root>/<repo name>`; repo tools read from here. */
  get root(): string {
    return this.options.root;
  }

  /** Clones or refreshes the repos, marks them in use, and returns their current commits. Reports each repo.
   *  `refreshMinutes` lets one agent refresh more or less often than the cache default. */
  async acquire(repos: RepoRef[], onProgress?: (progress: RepoProgress) => Promise<void>, refreshMinutes = this.options.refreshMinutes): Promise<Record<string, string>> {
    const commits: Record<string, string> = {};
    const acquired: RepoRef[] = [];

    // On a failure the repos taken so far are released, so a failed run never pins them.
    try {
      for (const repo of repos) {
        const progress = await this.acquireOne(repo, refreshMinutes);

        acquired.push(repo);
        commits[repo.name] = progress.commit;
        await onProgress?.(progress);
      }
    } catch (error) {
      this.release(acquired);
      throw error;
    }

    return commits;
  }

  /** Fetches a pull request's branches into the repo's cached clone (acquire the repo first) and checks the PR's source
   *  commit out as a separate worktree at `path`, so the shared default-branch checkout stays as it is. */
  async checkoutPullRequest(repo: RepoRef, pr: PullRequestRef, path: string): Promise<PullRequestCheckout> {
    const cwd = this.path(repo);
    const sourceRef = `refs/adoa/pr/${pr.id}/source`;
    const targetRef = `refs/adoa/pr/${pr.id}/target`;

    await this.git(["fetch", "origin", `+${pr.sourceRef}:${sourceRef}`, `+${pr.targetRef}:${targetRef}`], cwd, true);

    const sourceCommit = (await this.git(["rev-parse", sourceRef], cwd)).trim();
    const targetCommit = (await this.git(["rev-parse", targetRef], cwd)).trim();
    const mergeBase = (await this.git(["merge-base", targetCommit, sourceCommit], cwd)).trim();

    await removeFolder(path);
    // A partial clone downloads the files it checks out, hence the auth.
    await this.git(["worktree", "add", "--detach", "--force", path, sourceCommit], cwd, true);

    return { path, sourceCommit, targetCommit, mergeBase };
  }

  /** A pinned local commit (a branch no remote has) checked out detached at `path`, with `base` fetched from origin: same shape as checkoutPullRequest. A held worktree at `path` is refused, never removed.
   *  Acquire the repo first. */
  async checkoutBranchHead(repo: RepoRef, source: BranchHeadSource, path: string): Promise<PullRequestCheckout> {
    await this.refuseHeld(path);

    return checkoutBranchHead((args, cwd, needsAuth) => this.git(args, cwd, needsAuth), this.path(repo), source, path);
  }

  /** The runs whose commits of `branch` are not imported into the shared clone yet (their records are still open); empty when everything is there. */
  async pendingRunImport(repo: RepoRef, branch: string): Promise<RunRepoRecord[]> {
    return pendingRecordsOf(await this.runRepos.records(), repo.name, branch);
  }

  private async pendingImportMessageOf(repo: string, branch: string): Promise<string | null> {
    return pendingImportMessage(pendingRecordsOf(await this.runRepos.records(), repo, branch));
  }

  async bundleBranch(repo: RepoRef, base: string, sha: string): Promise<RepoBundle> {
    return bundleBranchOf((args, cwd, needsAuth) => this.git(args, cwd, needsAuth), this.path(repo), base, sha);
  }

  async buildFileChanges(repo: RepoRef, base: string, sha: string): Promise<string[]> {
    return buildFileChangesOf((args, cwd, needsAuth) => this.git(args, cwd, needsAuth), this.guardedGit, this.path(repo), base, sha);
  }

  /** A commit of the repo checked out as a separate worktree at `path` (a review's merge base, read for its unchanged files): detached, so no branch moves. The commit must be in
   *  the cached clone already (acquire the repo and check the pull request out first), and the caller must still hold the repo (acquire without release): a refresh of a repo nobody
   *  holds may rewrite its clone under the worktree. Remove it with removeCheckout. */
  async checkoutCommit(repo: RepoRef, commit: string, path: string): Promise<void> {
    await removeFolder(path);
    // A partial clone downloads the files it checks out, hence the auth.
    await this.git(["worktree", "add", "--detach", "--force", path, commit], this.path(repo), true);
  }

  /** A branch of its own for a run that writes (user decision 2026-10-25): a worktree at `path` on a new local branch
   *  started from the remote's `base`, so the shared checkout stays as it is. Acquire the repo first. Returns the base
   *  commit. */
  async checkoutNewBranch(repo: RepoRef, base: string, branch: string, path: string): Promise<string> {
    const cwd = this.path(repo);
    const remoteBase = `refs/remotes/origin/${base}`;

    await this.refuseHeld(path);
    await this.git(["fetch", "origin", `+refs/heads/${base}:${remoteBase}`], cwd, true);
    await removeFolder(path);
    // A partial clone downloads the files it checks out, hence the auth.
    await this.git(["worktree", "add", "--force", "-B", branch, path, remoteBase], cwd, true);

    return (await this.git(["rev-parse", "HEAD"], path)).trim();
  }

  /** A branch's own worktree at `path`, kept between runs (one per PBI): reused as it is while it is on `branch`, else
   *  checked out again from the local branch with its commits, else started from the remote's branch of that name (a
   *  pull request's branch a person set as the work branch), else from the remote's `base`. Acquire the repo first. */
  async openBranchWorktree(repo: RepoRef, base: string, branch: string, path: string): Promise<void> {
    if (await this.isWorktreeOn(path, branch)) {
      return;
    }

    if (await this.hasLocalBranch(repo, branch)) {
      await this.checkoutLocalBranch(repo, branch, path);

      return;
    }

    const start = (await this.hasRemoteBranch(repo, branch)) ? branch : base;

    await this.checkoutNewBranch(repo, start, branch, path);
  }

  /** Fetches the remote's `base` into `origin/<base>`: the clone is single-branch, so a base other than the repo's default (a hot-fix's release branch)
   *  is there only once fetched, and the checks against it (control files, the base's own files) need it even when the work branch already exists.
   *  A base the remote doesn't have is refused with a reason a person can act on. Acquire the repo first. */
  async fetchBase(repo: RepoRef, base: string): Promise<void> {
    if (!(await this.hasRemoteBranch(repo, base))) {
      throw new Error(`The base branch ${base} is not on the remote of ${repo.name}: correct the PBI's base (pbi_saveBranch, or answer its base-branch question again), then run again. Nothing was changed.`);
    }

    await this.git(["fetch", "origin", `+refs/heads/${base}:refs/remotes/origin/${base}`], this.path(repo), true);
  }

  /** Whether the repo's remote has the branch, asked at its URL, so it needs no clone (choosing a base before the repo is acquired). Only "ref not
   *  found" is false; a remote that can't be asked throws, so a base is never picked by mistake. */
  async remoteHasBranch(repo: RepoRef, branch: string): Promise<boolean> {
    try {
      await this.git(["ls-remote", "--exit-code", "--heads", repo.remoteUrl, `refs/heads/${branch}`], undefined, true);

      return true;
    } catch (error) {
      if (String(error).includes("exit code 2:")) {
        return false;
      }

      throw new Error(`Could not ask the remote of ${repo.name} whether it has branch ${branch}: ${(error as Error).message}`);
    }
  }

  /** Whether the worktree's branch contains `origin/<base>`: false for a branch cut from another base (an earlier run's, before the PBI's base was said).
   *  Fetch the base first. */
  isBasedOn(worktree: string, base: string): Promise<boolean> {
    return this.isAncestor(`refs/remotes/origin/${base}`, "HEAD", worktree);
  }

  /** Whether the remote has the branch. Only "ref not found" (ls-remote exit code 2) is false; a remote that can't be asked
   *  (network, auth, timeout) throws, so a work branch is never started from the base by mistake. Acquire the repo first. */
  async hasRemoteBranch(repo: RepoRef, branch: string): Promise<boolean> {
    try {
      await this.git(["ls-remote", "--exit-code", "--heads", "origin", `refs/heads/${branch}`], this.path(repo), true);

      return true;
    } catch (error) {
      if (String(error).includes("exit code 2:")) {
        return false;
      }

      throw new Error(`Could not ask the remote whether it has branch ${branch}: ${(error as Error).message}`);
    }
  }

  /** A branch that lives on the remote too (a pull request's source branch) brought up to the remote's tip in its worktree before a run: fetched, then
   *  fast-forwarded when the worktree is behind it. Commits the worktree has that the remote doesn't (an earlier run's) are kept; a branch with commits on
   *  both sides is refused, never reset or merged for the person. Acquire the repo and open the worktree first. */
  async followRemoteBranch(repo: RepoRef, branch: string, path: string): Promise<void> {
    const remoteRef = `refs/remotes/origin/${branch}`;

    await this.git(["fetch", "origin", `+refs/heads/${branch}:${remoteRef}`], this.path(repo), true);

    const local = (await this.git(["rev-parse", "HEAD"], path)).trim();
    const remote = (await this.git(["rev-parse", remoteRef], path)).trim();

    if (local === remote || (await this.isAncestor(remote, local, path))) {
      return;
    }

    if (!(await this.isAncestor(local, remote, path))) {
      throw new Error(`Branch ${branch} has commits that origin/${branch} doesn't have, and origin/${branch} has commits it doesn't (it was pushed to after an earlier run): it can't be fast-forwarded, and local commits are never reset away. Merge or rebase it by hand, then run again. Nothing was changed.`);
    }

    await this.git(["merge", "--ff-only", "--quiet", remoteRef], path);
  }

  /** Holds a branch's worktree for a person until they are done with it (user decision 2026-10-29: an implementation's
   *  worktree outlives its run until the hand-over task closes): git's lock keeps `worktree prune` and `worktree remove`
   *  off it, and openBranchWorktree never replaces it. Holding it again replaces the reason. */
  async holdWorktree(path: string, reason: string): Promise<void> {
    await this.releaseWorktree(path);
    await this.git(["worktree", "lock", "--reason", reason, path], path);
  }

  /** Gives a held worktree back; nothing happens to one that isn't held. */
  async releaseWorktree(path: string): Promise<void> {
    if ((await this.heldReason(path)) !== null) {
      await this.git(["worktree", "unlock", path], path);
    }
  }

  /** Every held worktree of the cache. */
  heldWorktrees(): Promise<HeldWorktree[]> {
    return listHeldWorktrees(this.options.root, (args, cwd) => this.git(args, cwd));
  }

  /** Gives a held worktree back unless it holds work only its person has (uncommitted changes, commits no remote has): the next run of its branch may remake the folder.
   *  Returns why it was kept, or null when it was released or was not held. */
  async releaseWhenNothingUnsaved(path: string): Promise<string | null> {
    if ((await this.heldReason(path)) === null) {
      return null;
    }

    const unsaved = await unsavedWorkOf((args, cwd, needsAuth) => this.git(args, cwd, needsAuth), path);

    if (unsaved !== null) {
      return unsaved;
    }

    await this.releaseWorktree(path);

    return null;
  }

  /** Why a worktree is held (its lock's reason, possibly empty), or null when it isn't held or doesn't exist. */
  async heldReason(path: string): Promise<string | null> {
    if (!(await exists(join(path, ".git")))) {
      return null;
    }

    const adminDir = await this.adminDirOf(path);

    return adminDir === null ? null : readAdminText(join(adminDir, "locked")).then((reason) => reason?.trim() ?? null);
  }

  // The worktree's admin dir in the cache, read from the cache and not from the worktree's own `.git`: a run can write that.
  // A worktree git no longer knows has no hold; one the cache does not know (a repo of the agent's own) is refused.
  private async adminDirOf(path: string): Promise<string | null> {
    try {
      const dirs = await this.config.locate(path);

      if (!dirs) {
        throw new RepoGuardError(`${path} has a .git that is not one of a cached repo's; its hold is not read.`);
      }

      return dirs.env.GIT_DIR ?? null;
    } catch (error) {
      if (error instanceof StaleWorktreeError) {
        return null;
      }

      throw error;
    }
  }

  /** Makes the run's own git dir for the sandbox of a worktree that is open (see RunRepos); the worktree's `.git` file then names it. */
  openRunRepo(repo: RepoRef, runId: string, branch: string, worktree: string, sharedAdmin: string): Promise<OpenedRunRepo> {
    return this.runRepos.open({ repo: repo.name, runId, branch, worktree, sharedAdmin });
  }

  /** Takes the run's branch from the bundle its sandbox made (RunRepos.import). */
  importRunBranch(repo: RepoRef, runId: string, bundleFile: string): Promise<RunImportOutcome> {
    return this.runRepos.import(repo.name, runId, bundleFile);
  }

  /** A run that made no commit: its git dir may be removed. */
  markRunRepoDone(repo: RepoRef, runId: string): Promise<void> {
    return this.runRepos.markNothingToImport(repo.name, runId);
  }

  /** The worktree's `.git` file names the shared clone's admin dir again; the run's git dir and record stay (its branch was not taken yet). */
  pointRunWorktreeBack(repo: RepoRef, runId: string): Promise<void> {
    return this.runRepos.pointBack(repo.name, runId);
  }

  /** Removes the run's git dir and record; the worktree's `.git` file names the shared clone's admin dir again. */
  removeRunRepo(repo: RepoRef, runId: string): Promise<void> {
    return this.runRepos.remove(repo.name, runId);
  }

  /** A file of `origin/<base>` in the shared clone, read with the runner's git (`git show`), never from a worktree: what the agent writes there, or commits on its
   *  own branch, is not what this returns. Not read when the file is not there or is over `maxBytes`. */
  async readBaseFile(repo: RepoRef, base: string, path: string, maxBytes: number): Promise<BaseFileRead> {
    const spec = `origin/${base}:${path}`;
    const size = await this.git(["cat-file", "-s", spec], this.path(repo), true).then((output) => Number(output.trim()), () => null);

    if (size === null || Number.isNaN(size)) {
      return { found: false, reason: `${path} is not in origin/${base}` };
    }

    if (size > maxBytes) {
      return { found: false, reason: `${path} in origin/${base} is ${size} bytes, over the ${maxBytes} that are read` };
    }

    return { found: true, text: await this.git(["show", spec], this.path(repo), true) };
  }

  /** Parks a run whose bundle the runner refused: not tried again, its git dir and record stay for a person. */
  parkRunImport(repo: RepoRef, runId: string, reason: string): Promise<void> {
    return this.runRepos.park(repo.name, runId, reason);
  }

  /** Counts a failed try to take a cut-off run's branch; returns how many there have been. */
  noteFailedRunImport(repo: RepoRef, runId: string): Promise<number> {
    return this.runRepos.noteFailedImport(repo.name, runId);
  }

  /** The agent control files and submodules the commits of the worktree's branch have changed since `origin/<base>`, which a run that loads the worktree's
   *  `.claude` or `.codex` would execute: none for a branch started from the base and imported through RunRepos. */
  controlFilesChangedSince(worktree: string, base: string): Promise<string[]> {
    return agentControlChanges(this.guardedGit, worktree, `origin/${base}`, "HEAD");
  }

  /** The runs whose git dirs the runner has not finished with (for the import after a crash). */
  runRepoRecords(): Promise<RunRepoRecord[]> {
    return this.runRepos.records();
  }

  /** Records the repo's branch refs for a run whose worktree is open, to put back what the run's git moves in other branches (ForeignRefGuard). */
  recordForeignRefs(repo: RepoRef, runId: string, ownBranch: string): Promise<void> {
    return this.foreignRefs.record(repo.name, this.path(repo), runId, ownBranch);
  }

  /** When the run ends: puts back the refs the run moved or deleted, but not a branch `isHeld` calls someone else's. Returns the refs put back. */
  restoreForeignRefs(repo: RepoRef, runId: string, isHeld?: BranchHolder): Promise<string[]> {
    return this.foreignRefs.restore(repo.name, runId, isHeld);
  }

  /** At the runner's start: puts back the refs of runs that were cut off by a crash (their records are still here). */
  restoreLeftoverRefs(liveRunIds: ReadonlySet<string>, holderFor?: BranchHolderFor): Promise<string[]> {
    return this.foreignRefs.restoreLeftovers(liveRunIds, holderFor);
  }

  /** The git dirs of a worktree of the cache, from the cache and not from the worktree's own `.git`; null for a folder that is no worktree of it. */
  async worktreeGitDirs(path: string): Promise<WorktreeGitDirs | null> {
    const dirs = await this.config.locate(path);
    const adminDir = dirs?.env.GIT_DIR;

    return dirs && adminDir ? { commonDir: dirs.commonDir, adminDir } : null;
  }

  /** Commits every change of a worktree as `author`; null when there is nothing to commit. Hooks don't run. A commit that
   *  carries the run's working files (.planning, .claude, ...) is refused with a CommitRefusedError that names them; nothing is
   *  committed, and what was staged stays staged. */
  async commitAll(path: string, message: string, author: { name: string; email: string }): Promise<string | null> {
    await this.stageAll(path, false);

    if (!(await this.git(["diff", "--cached", "--name-only"], path, false, NO_LAZY_FETCH)).trim()) {
      return null;
    }

    const refusal = agentFilesRefusal(await agentFilesStaged(path));

    if (refusal) {
      throw new CommitRefusedError(refusal);
    }

    await this.git(["-c", `user.name=${author.name}`, "-c", `user.email=${author.email}`, "commit", "--no-verify", "--quiet", "-m", message], path, false, NO_LAZY_FETCH);

    return (await this.git(["rev-parse", "HEAD"], path, false, NO_LAZY_FETCH)).trim();
  }

  // `git add --all` of everything but the folders that hold a repo of their own, tracked (a gitlink) or not: git would otherwise look inside, at a `.git`
  // and a config the agent wrote, and could run what they name (a filter, a promisor remote's program) with the runner's rights.
  private async stageAll(path: string, isIntentToAdd: boolean): Promise<void> {
    const nested = await this.embeddedRepos(path);
    const skip = nested.map((folder) => `:(exclude,literal)${folder}`);

    await this.git(["add", "--all", ...(isIntentToAdd ? ["--intent-to-add"] : []), "--", ".", ...skip], path, false, NO_LAZY_FETCH);
  }

  // The untracked repos (`ls-files --others` names one as a folder, without looking inside) and the gitlinks of the index.
  private async embeddedRepos(path: string): Promise<string[]> {
    const untracked = (await this.git(["ls-files", "--others", "--exclude-standard", "-z"], path, false, NO_LAZY_FETCH)).split("\0").filter((name) => name.endsWith("/"));
    const tracked = (await this.git(["ls-files", "--stage", "-z"], path, false, NO_LAZY_FETCH)).split("\0").filter((line) => line.startsWith("160000 ")).map((line) => line.slice(line.indexOf("\t") + 1));

    return [...new Set([...untracked, ...tracked])].map((name) => name.replace(/\/$/, ""));
  }

  /** The worktree's changes since its last commit, new files included (`git add --intent-to-add`). */
  async workingDiff(path: string): Promise<string> {
    await this.stageAll(path, true);

    return this.git(["diff", "--no-color", "--no-ext-diff", "--find-renames", "HEAD"], path, true);
  }

  /** Pushes a worktree's commits to the remote's `branch`; never forced, so it can't overwrite anyone's commits. With the
   *  `base` the branch was started from, a branch whose commits add the run's working files (whatever made them) is refused
   *  with a CommitRefusedError and nothing is pushed. */
  async pushBranch(path: string, branch: string, base?: string): Promise<void> {
    const added = base ? await agentFilesOnBranch(path, `origin/${base}`) : [];

    if (added.length > 0) {
      throw new CommitRefusedError(branchFilesRefusal(added));
    }

    await this.git(["push", "--quiet", "origin", `HEAD:refs/heads/${branch}`], path, true);
  }

  /** A unified diff between two commits of the repo, optionally limited to `paths`. File contents of a partial clone are
   *  downloaded on demand, hence the auth. */
  diff(repo: RepoRef, base: string, head: string, paths: string[] = []): Promise<string> {
    return this.git(["diff", "--no-color", "--no-ext-diff", "--find-renames", "--unified=3", base, head, "--", ...paths], this.path(repo), true);
  }

  /** Removes a worktree made by checkoutPullRequest; also when git no longer knows it (e.g. after a crash). */
  async removeCheckout(repo: RepoRef, path: string): Promise<void> {
    const cwd = this.path(repo);

    await this.git(["worktree", "remove", "--force", path], cwd).catch(() => "");
    await removeFolder(path);
    await this.git(["worktree", "prune"], cwd);
  }

  release(repos: RepoRef[]): void {
    repos.forEach((repo) => this.inUse.set(repo.name, Math.max(0, (this.inUse.get(repo.name) ?? 1) - 1)));
  }

  private async isWorktreeOn(path: string, branch: string): Promise<boolean> {
    if (!(await exists(join(path, ".git")))) {
      return false;
    }

    // A worktree git no longer knows is not on the branch and is made again; one the guard refuses stays as it is.
    const head = await this.git(["rev-parse", "--abbrev-ref", "HEAD"], path).catch(keepGuardRefusal);

    return head.trim() === branch;
  }

  // A held worktree is a person's: it is never removed or made again under them.
  private async refuseHeld(path: string): Promise<void> {
    const held = await this.heldReason(path);

    if (held !== null) {
      throw new Error(`The worktree ${path} is held (${held || "locked"}); it is left as it is.`);
    }
  }

  private isAncestor(ancestor: string, descendant: string, path: string): Promise<boolean> {
    return this.git(["merge-base", "--is-ancestor", ancestor, descendant], path).then(() => true, () => false);
  }

  private hasLocalBranch(repo: RepoRef, branch: string): Promise<boolean> {
    return this.git(["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], this.path(repo)).then(() => true, () => false);
  }

  // A worktree folder removed by hand still blocks its branch until git prunes it. A held one (a person switched its
  // branch while reviewing it) is never removed.
  private async checkoutLocalBranch(repo: RepoRef, branch: string, path: string): Promise<void> {
    const cwd = this.path(repo);

    await this.refuseHeld(path);
    await removeFolder(path);
    await this.git(["worktree", "prune"], cwd);
    // A partial clone downloads the files it checks out, hence the auth.
    await this.git(["worktree", "add", path, branch], cwd, true);
  }

  private async acquireOne(repo: RepoRef, refreshMinutes: number): Promise<RepoProgress> {
    const started = Date.now();
    const action = await this.ensure(repo, refreshMinutes);

    this.defaultBranches.set(repo.name, repo.defaultBranch);

    await excludeAgentFiles(join(this.path(repo), ".git"));

    this.inUse.set(repo.name, (this.inUse.get(repo.name) ?? 0) + 1);

    const commit = (await this.git(["rev-parse", "HEAD"], this.path(repo))).trim();

    return { repo: repo.name, action, durationMs: Date.now() - started, commit };
  }

  private async ensure(repo: RepoRef, refreshMinutes: number): Promise<RepoProgress["action"]> {
    const isCloned = await this.isHealthyCheckout(repo);

    if (!isCloned) {
      await this.clone(repo);

      return "clone";
    }

    if (!this.isRefreshDue(repo, refreshMinutes)) {
      return "reuse";
    }

    await this.refresh(repo);

    return "refresh";
  }

  // A clone interrupted half-way leaves a .git without commits; it is removed and cloned again.
  private async isHealthyCheckout(repo: RepoRef): Promise<boolean> {
    if (!(await exists(join(this.path(repo), ".git")))) {
      return false;
    }

    // A clone from before the guard may hold settings the runner's own clone does not write: they are removed, the clone and
    // its branches stay (CommonConfigGuard).
    await this.config.adopt(this.path(repo), repo.remoteUrl);

    const hasHead = await this.git(["rev-parse", "--verify", "HEAD"], this.path(repo)).then(() => true, () => false);

    if (!hasHead) {
      await removeCheckoutFolder(this.path(repo));
    } else {
      await lockRepoControlFiles(this.path(repo));
    }

    return hasHead;
  }

  private async clone(repo: RepoRef): Promise<void> {
    // Partial clone: full history for git_log, file contents only for the checked-out version.
    await this.git(["clone", "--filter=blob:none", "--single-branch", "--branch", repo.defaultBranch, repo.remoteUrl, this.path(repo)], undefined, true);
    await this.config.record(this.path(repo));
    await lockRepoControlFiles(this.path(repo));
    this.lastFetch.set(repo.name, Date.now());
  }

  private async refresh(repo: RepoRef): Promise<void> {
    await this.git(["fetch", "origin", repo.defaultBranch], this.path(repo), true);
    // A partial clone downloads the files the reset changes, hence the auth.
    await this.git(["reset", "--hard", `origin/${repo.defaultBranch}`], this.path(repo), true);
    this.lastFetch.set(repo.name, Date.now());
  }

  private isRefreshDue(repo: RepoRef, refreshMinutes: number): boolean {
    const isIdle = (this.inUse.get(repo.name) ?? 0) === 0;
    const age = Date.now() - (this.lastFetch.get(repo.name) ?? 0);

    return isIdle && age >= refreshMinutes * 60_000;
  }

  // git() checks the shared config before the runner's git touches the repo (CommonConfigGuard, registered above).
  private git(args: string[], cwd?: string, needsAuth = false, env: Record<string, string> = {}): Promise<string> {
    return git(args, cwd, needsAuth ? this.authConfig() : [], (this.options.gitTimeoutMinutes ?? 15) * 60_000, env);
  }

  private authConfig(): string[] {
    if (this.options.gitAuth) {
      return this.options.gitAuth();
    }

    return this.options.authHeader ? [`http.extraHeader=${this.options.authHeader}`] : [];
  }

  private path(repo: RepoRef): string {
    return join(this.options.root, repo.name);
  }
}

// For a git call whose failure means "not there": a refusal of the guard is not that, and is let through.
function keepGuardRefusal(error: unknown): string {
  if (error instanceof RepoGuardError) {
    throw error;
  }

  return "";
}

async function exists(path: string): Promise<boolean> {
  return access(path).then(() => true, () => false);
}
