import type { RepoCache } from "@agenttools/runtime";

/** After a run, once its writers have read what they need: its git dir goes when its branch is in the shared clone. When taking the branch failed, the git dir
 *  stays with its record (the next run of the branch, or the next start, retries), and the worktree's `.git` file names the shared clone's admin dir again, so
 *  nothing in the worktree points at a git dir the run is done with. */
export async function settleRunRepos(cache: Pick<RepoCache, "runRepoRecords" | "removeRunRepo" | "pointRunWorktreeBack">, runId: number): Promise<void> {
  const records = (await cache.runRepoRecords()).filter((record) => record.runId === String(runId));

  for (const record of records) {
    const repo = { name: record.repo, remoteUrl: "", defaultBranch: "" };

    await (record.isImported === true ? cache.removeRunRepo(repo, record.runId) : cache.pointRunWorktreeBack(repo, record.runId));
  }
}
