import type { GitRunner } from "../models/GitRunner";
import type { RepoBundle } from "../models/RepoBundle";
import { makeBranchBundle, mergeBaseWithRemote } from "./branchBundle";
import { buildFileChanges } from "./buildFileChanges";

type Git = (args: string[], cwd: string, needsAuth?: boolean) => Promise<string>;

/** A bundle of a local branch's commits (`sha`) since its merge base with the remote branch `base`, in a temp file the owner removes with `dispose`. The repo is acquired. */
export async function bundleBranchOf(git: Git, cwd: string, base: string, sha: string): Promise<RepoBundle> {
  return makeBranchBundle(git, cwd, await mergeBaseWithRemote(git, cwd, base, sha), sha);
}

/** The paths of a local branch (`sha`) since its merge base with the remote branch `base` that change what a host build runs: agent control files, MSBuild imports, package feeds
 *  and package scripts (buildFileChanges). The repo is acquired. */
export async function buildFileChangesOf(git: Git, guarded: GitRunner, cwd: string, base: string, sha: string): Promise<string[]> {
  return buildFileChanges(guarded, cwd, await mergeBaseWithRemote(git, cwd, base, sha), sha);
}
