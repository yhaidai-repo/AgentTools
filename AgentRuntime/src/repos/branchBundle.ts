import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RepoBundle } from "../models/RepoBundle";

type Git = (args: string[], cwd: string, needsAuth?: boolean) => Promise<string>;

const COMMIT_ID = /^[0-9a-f]{40}$/i;
// git bundle names refs, never a bare commit: the tip gets a short-lived ref of its own.
const BUNDLE_REF = "refs/powerloom/bundle/";

/** The commit a local branch's changes start after: its merge base with the remote's `base` branch, which is fetched first. */
export async function mergeBaseWithRemote(git: Git, cwd: string, base: string, sha: string): Promise<string> {
  requireCommitId(sha);

  const baseRef = `refs/remotes/origin/${base}`;

  await git(["fetch", "origin", `+refs/heads/${base}:${baseRef}`], cwd, true);

  return (await git(["merge-base", baseRef, sha], cwd)).trim();
}

/** A bundle of `mergeBase..sha` in a temp folder; a repo that has `mergeBase` takes it. Throws when git cannot make it (no new commit included). */
export async function makeBranchBundle(git: Git, cwd: string, mergeBase: string, sha: string): Promise<RepoBundle> {
  const folder = await mkdtemp(join(tmpdir(), "branch-bundle-"));
  const file = join(folder, "branch.bundle");
  const dispose = () => rm(folder, { recursive: true, force: true });

  try {
    await bundleTip(git, cwd, file, mergeBase, sha);

    return { file, base: mergeBase, sha, bytes: (await stat(file)).size, dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}

async function bundleTip(git: Git, cwd: string, file: string, mergeBase: string, sha: string): Promise<void> {
  const ref = `${BUNDLE_REF}${sha}`;

  await git(["update-ref", ref, sha], cwd);

  try {
    await git(["bundle", "create", file, ref, `^${mergeBase}`], cwd, true);
  } finally {
    await git(["update-ref", "-d", ref], cwd).catch(() => "");
  }
}

function requireCommitId(commit: string): void {
  if (!COMMIT_ID.test(commit)) {
    throw new Error(`Not a full commit id: ${commit}`);
  }
}
