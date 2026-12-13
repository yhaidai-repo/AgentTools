import { join } from "node:path";
import { exitCodeOf } from "./GitCommandError";
import type { RepoRefReader } from "../models/RepoRefReader";
import type { RefReaderHooks } from "../models/RefReaderHooks";
import type { RemoteBranchState } from "../models/RemoteBranchState";
import type { ResolvedRef } from "../models/ResolvedRef";

type Git = (args: string[], cwd: string) => Promise<string>;

const COMMIT_ID = /^[0-9a-f]{7,40}$/i;
const FETCHED_PREFIX = "refs/powerloom/heads/";
const REFETCH_MS = 5 * 60_000;
const NOT_PUSHED = "local, not pushed";
const PC_ONLY = "PC checkout, not pushed";
const DIVERGED = "local, diverged from origin";
const UNREACHABLE = "local, remote unreachable";

// Other branches are fetched on demand into refs/powerloom/heads/*, never into the checkout, so a run reading a branch
// can't move the files another run reads. Blobs of the partial clone download as they are read.
export class GitRefReader implements RepoRefReader {
  private readonly fetchedAt = new Map<string, number>();

  constructor(
    private readonly root: string,
    private readonly git: Git,
    private readonly hooks: RefReaderHooks = {},
  ) {}

  async listBranches(repo: string, filter: string): Promise<string[]> {
    const local = await this.localOnlyBranches(repo);
    const remote = await this.remoteBranchNames(repo, local.length > 0);
    const unpushed = local.filter((name) => !remote.names.includes(name));
    const note = remote.isReachable ? NOT_PUSHED : UNREACHABLE;
    const wanted = filter.toLowerCase();
    const matches = (name: string) => name.toLowerCase().includes(wanted);

    return [...remote.names.filter(matches), ...unpushed.filter(matches).map((name) => `${name} (${note})`)].sort();
  }

  async resolve(repo: string, ref: string): Promise<ResolvedRef> {
    requireSafeRef(ref);

    if (COMMIT_ID.test(ref)) {
      return { ref, commit: await this.commitOf(repo, ref) };
    }

    const pendingImport = (await this.hooks.pendingImport?.(repo, ref)) ?? undefined;
    const resolved = await this.resolveBranch(repo, ref, pendingImport);

    return pendingImport ? { ...resolved, pendingImport } : resolved;
  }

  async listTree(repo: string, commit: string, path: string): Promise<string[]> {
    const output = await this.git(["ls-tree", `${commit}:${path}`], this.path(repo));

    return output.split("\n").filter(Boolean).map(treeEntryName).sort();
  }

  show(repo: string, commit: string, path: string): Promise<string> {
    return this.git(["show", `${commit}:${path}`], this.path(repo));
  }

  async grep(repo: string, commit: string, query: string, glob?: string): Promise<string[]> {
    const pathspec = glob ? ["--", glob] : [];
    const output = await this.git(["grep", "-n", "-I", "-i", "--fixed-strings", "-e", query, commit, ...pathspec], this.path(repo)).catch(noMatches);

    return output.split("\n").filter(Boolean).map((line) => line.slice(commit.length + 1));
  }

  log(repo: string, commit: string, path: string, limit: number): Promise<string> {
    return this.git(["log", `-n${limit}`, "--date=short", "--pretty=format:%h %ad %an: %s", commit, "--", path || "."], this.path(repo));
  }

  diff(repo: string, base: string, head: string, path?: string): Promise<string> {
    return this.git(["diff", "--no-color", "--no-ext-diff", "--find-renames", "--unified=3", base, head, "--", ...(path ? [path] : [])], this.path(repo));
  }

  private async resolveBranch(repo: string, ref: string, pendingImport?: string): Promise<ResolvedRef> {
    if (await this.isLocalBranch(repo, ref)) {
      return this.resolveLocalBranch(repo, ref);
    }

    const pcCommit = await this.hooks.pcBranch?.(repo, ref);

    return pcCommit ? { ref, commit: pcCommit, note: PC_ONLY } : this.resolveRemoteBranch(repo, ref, pendingImport);
  }

  // A branch the repo has no local copy of and the run's PC checkout lacks. A pending import is named in the error, since its commits may be the ones asked for.
  private async resolveRemoteBranch(repo: string, ref: string, pendingImport?: string): Promise<ResolvedRef> {
    try {
      await this.fetchBranch(repo, ref);

      return { ref, commit: await this.commitOf(repo, `${FETCHED_PREFIX}${ref}`) };
    } catch (error) {
      const pending = pendingImport ? `\nNote on ${ref}: ${pendingImport}` : "";

      throw new Error(`${(error as Error).message}\n${ref} is not on the remote, in the clone or in the run's PC checkout.${pending}`);
    }
  }

  // A local branch the remote doesn't have is read as it is; with a remote twin, the one that has the other's commits wins.
  private async resolveLocalBranch(repo: string, ref: string): Promise<ResolvedRef> {
    const local = await this.commitOf(repo, `refs/heads/${ref}`);
    const remote = await this.remoteState(repo, ref);

    if (remote.status === "unreachable") {
      return { ref, commit: local, note: UNREACHABLE };
    }

    if (remote.status === "absent") {
      return { ref, commit: local, note: NOT_PUSHED };
    }

    return this.newerOf(repo, ref, local, remote.tip);
  }

  private async newerOf(repo: string, ref: string, local: string, remote: string): Promise<ResolvedRef> {
    if (remote === local || (await this.isAncestor(repo, local, remote))) {
      return { ref, commit: remote };
    }

    if (await this.isAncestor(repo, remote, local)) {
      return { ref, commit: local, note: NOT_PUSHED };
    }

    return { ref, commit: local, note: DIVERGED };
  }

  // Asked fresh every time (a push must not leave "not pushed" stale). "Not found" is ls-remote's exit code 2, whatever the language of git;
  // any other failure means the remote could not be asked, and the local branch is read as it is.
  private async remoteState(repo: string, branch: string): Promise<RemoteBranchState> {
    try {
      await this.git(["ls-remote", "--exit-code", "--heads", "origin", `refs/heads/${branch}`], this.path(repo));
      await this.fetchBranch(repo, branch, true);
    } catch (error) {
      return this.remoteStateAfterFailure(repo, branch, error);
    }

    return { status: "tip", tip: await this.commitOf(repo, `${FETCHED_PREFIX}${branch}`) };
  }

  private async remoteStateAfterFailure(repo: string, branch: string, error: unknown): Promise<RemoteBranchState> {
    if (exitCodeOf(error) !== 2) {
      return { status: "unreachable" };
    }

    await this.git(["update-ref", "-d", `${FETCHED_PREFIX}${branch}`], this.path(repo)).catch(() => "");
    this.fetchedAt.delete(`${repo}:${branch}`);

    return { status: "absent" };
  }

  // The remote's branch names; with local branches to show, a remote that can't be asked is no failure.
  private async remoteBranchNames(repo: string, hasLocalBranches: boolean): Promise<{ names: string[]; isReachable: boolean }> {
    try {
      const output = await this.git(["ls-remote", "--heads", "origin"], this.path(repo));

      return { names: output.split("\n").filter(Boolean).map((line) => line.split("\t")[1].replace("refs/heads/", "")), isReachable: true };
    } catch (error) {
      if (!hasLocalBranches) {
        throw error;
      }

      return { names: [], isReachable: false };
    }
  }

  private async fetchBranch(repo: string, branch: string, isForced = false): Promise<void> {
    const key = `${repo}:${branch}`;

    if (!isForced && Date.now() - (this.fetchedAt.get(key) ?? 0) < REFETCH_MS) {
      return;
    }

    await this.git(["fetch", "origin", `+refs/heads/${branch}:${FETCHED_PREFIX}${branch}`], this.path(repo));
    this.fetchedAt.set(key, Date.now());
  }

  // The repo's default branch is its checkout, reset to origin on refresh: not a local change.
  private async isLocalBranch(repo: string, branch: string): Promise<boolean> {
    const exists = await this.git(["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], this.path(repo)).then(() => true, () => false);

    return exists && branch !== (await this.defaultBranch(repo));
  }

  private async defaultBranch(repo: string): Promise<string | null> {
    return this.hooks.defaultBranch?.(repo) ?? (await this.git(["symbolic-ref", "--short", "-q", "HEAD"], this.path(repo)).then((name) => name.trim(), () => null));
  }

  private async localOnlyBranches(repo: string): Promise<string[]> {
    const output = await this.git(["for-each-ref", "--format=%(refname:lstrip=2)", "refs/heads/"], this.path(repo));
    const defaultBranch = await this.defaultBranch(repo);

    return output.split("\n").filter((name) => name && name !== defaultBranch);
  }

  private isAncestor(repo: string, ancestor: string, descendant: string): Promise<boolean> {
    return this.git(["merge-base", "--is-ancestor", ancestor, descendant], this.path(repo)).then(() => true, noAncestry);
  }

  private async commitOf(repo: string, ref: string): Promise<string> {
    return (await this.git(["rev-parse", "--verify", `${ref}^{commit}`], this.path(repo))).trim();
  }

  private path(repo: string): string {
    return join(this.root, repo);
  }
}

// Arguments go to git without a shell, but a ref starting with '-' would still be read as an option.
function requireSafeRef(ref: string): void {
  if (!ref || ref.startsWith("-") || ref.includes("..") || /[\s~^:?*[\\]/.test(ref)) {
    throw new Error(`Not a branch name or commit id: ${ref}`);
  }
}

// `<mode> <type> <id>\t<name>`; folders end with '/'.
function treeEntryName(line: string): string {
  const [meta, name] = line.split("\t");

  return meta.split(" ")[1] === "tree" ? `${name}/` : name;
}

// git grep exits with 1 when nothing matches.
function noMatches(error: unknown): string {
  if (exitCodeOf(error) === 1) {
    return "";
  }

  throw error;
}

// merge-base --is-ancestor exits with 1 when it is not an ancestor; any other failure is a real one.
function noAncestry(error: unknown): boolean {
  if (exitCodeOf(error) === 1) {
    return false;
  }

  throw error;
}
