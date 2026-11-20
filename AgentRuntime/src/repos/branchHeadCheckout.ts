import type { BranchHeadSource } from "../models/BranchHeadSource";
import type { PullRequestCheckout } from "../models/PullRequestCheckout";
import { removeFolder } from "./removeFolder";

type Git = (args: string[], cwd: string, needsAuth?: boolean) => Promise<string>;

const COMMIT_ID = /^[0-9a-f]{40}$/i;

// A pinned local commit checked out detached; only the base is fetched, so no branch or hold of the shared clone moves.
export async function checkoutBranchHead(git: Git, cwd: string, source: BranchHeadSource, path: string): Promise<PullRequestCheckout> {
  requireCommitId(source.sourceCommit);

  const baseRef = `refs/remotes/origin/${source.base}`;

  await git(["fetch", "origin", `+refs/heads/${source.base}:${baseRef}`], cwd, true);

  const sourceCommit = (await git(["rev-parse", "--verify", `${source.sourceCommit}^{commit}`], cwd)).trim();
  const targetCommit = (await git(["rev-parse", baseRef], cwd)).trim();
  const mergeBase = (await git(["merge-base", targetCommit, sourceCommit], cwd)).trim();

  await removeFolder(path);
  // A partial clone downloads the files it checks out, hence the auth.
  await git(["worktree", "add", "--detach", "--force", path, sourceCommit], cwd, true);

  return { path, sourceCommit, targetCommit, mergeBase };
}

function requireCommitId(commit: string): void {
  if (!COMMIT_ID.test(commit)) {
    throw new Error(`Not a full commit id: ${commit}`);
  }
}
