type Git = (args: string[], cwd: string) => Promise<string>;

// A person's branches land here, apart from the runner's own branches and from the remote's.
export const PC_BRANCH_PREFIX = "refs/powerloom/pc/";

const BRANCH_NAME = /^(?!-)(?!.*\.\.)[^\s~^:?*[\\]+$/;

/** A branch of a person's checkout fetched into the cached clone at `cwd`, from that checkout's git dir (`gitDir`, read-only under the repos mount): a fetch only
 *  reads the source repo, so nothing there is written, reset or checked out, and its hooks never run (the runner's git config). Returns the branch's commit;
 *  throws for a checkout of another repo. */
export async function fetchPcBranch(git: Git, cwd: string, gitDir: string, branch: string): Promise<string> {
  requireBranchName(branch);

  const ref = `${PC_BRANCH_PREFIX}${branch}`;

  await git(["fetch", "--quiet", "--no-tags", "--no-write-fetch-head", gitDir, `+refs/heads/${branch}:${ref}`], cwd);
  await requireSharedHistory(git, cwd, ref);

  return (await git(["rev-parse", "--verify", `${ref}^{commit}`], cwd)).trim();
}

// A checkout of another repo shares no commit with the clone's checkout: its branch is dropped again, never read.
async function requireSharedHistory(git: Git, cwd: string, ref: string): Promise<void> {
  const isShared = await git(["merge-base", "HEAD", ref], cwd).then(() => true, () => false);

  if (isShared) {
    return;
  }

  await git(["update-ref", "-d", ref], cwd);
  throw new Error("it shares no history with this repo (a checkout of another repo)");
}

function requireBranchName(branch: string): void {
  if (!BRANCH_NAME.test(branch)) {
    throw new Error(`Not a branch name: ${branch}`);
  }
}
