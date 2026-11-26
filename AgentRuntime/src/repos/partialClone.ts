import type { RepoRef } from "../models/RepoRef";
import { removeCheckoutFolder } from "./removeFolder";

type Git = (args: string[], cwd: string | undefined, needsAuth?: boolean) => Promise<string>;

/** Clones `repo` into `path` as a partial clone: full history for git_log, file contents only for the checked-out version.
 *  `beforeCheckout` runs between the clone and its checkout (the config guard records the new clone there, before the runner's
 *  git works in it). */
export async function clonePartial(git: Git, repo: RepoRef, path: string, beforeCheckout: () => Promise<void>): Promise<void> {
  await cloneWithoutCheckout(git, repo, path);
  await beforeCheckout();
  await checkOutClone(git, path);
}

// The checkout downloads the file contents, so it is a step of its own, retried on its own: a clone retried after its own
// checkout failed would find its folder taken and fail for that reason, hiding the network failure (KI-028).
async function cloneWithoutCheckout(git: Git, repo: RepoRef, path: string): Promise<void> {
  await git(["clone", "--no-checkout", "--filter=blob:none", "--single-branch", "--branch", repo.defaultBranch, repo.remoteUrl, path], undefined, true);
}

// A checkout that still fails removes the clone, so the next acquire clones again instead of taking a clone without files for a healthy one.
async function checkOutClone(git: Git, path: string): Promise<void> {
  try {
    await git(["reset", "--hard", "HEAD"], path, true);
  } catch (error) {
    await removeCheckoutFolder(path);

    throw error;
  }
}
