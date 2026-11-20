import { localItem } from "@powerloom/db";
import type { AgentRunJob } from "@powerloom/core";
import type { RepoRef } from "@agenttools/runtime";
import { eq } from "drizzle-orm";
import { unpushedAmong } from "../devHubSources/unpushedBranches";
import type { AgentDeps } from "../models/AgentDeps";
import { agentRepos, type CatalogRepoRef } from "../repos/agentRepos";
import type { RepoSource } from "../models/RepoSource";
import type { PinnedSource } from "./models/PinnedSource";

type TaskData = { branch?: string; repo?: string };
type FindRepos = (db: AgentDeps["db"], sources: RepoSource[]) => Promise<CatalogRepoRef[]>;

/** The commit a sandbox copy takes for a run whose task names a branch only the runner has (unpushed): the repo's folder in the sandbox is that commit, not the default branch. Undefined for any
 *  other task. The sandbox runs inside the container, so the vault's host-build setting and the control-file approval (which guard DevHub building on this PC) do not apply to it. The runner calls
 *  `dispose` when the run ends. */
export async function pinnedSourceOf(deps: AgentDeps, job: AgentRunJob, findRepos: FindRepos = agentRepos): Promise<PinnedSource | undefined> {
  const [task] = await deps.db.select().from(localItem).where(eq(localItem.id, job.taskId));
  const { branch, repo } = (task?.data ?? {}) as TaskData;

  if (!task || !branch || !repo) {
    return undefined;
  }

  const repos = await findRepos(deps.db, [{ vault: task.vault, names: [repo] }]);
  const context = { vault: task.vault, agentId: job.agentId, runId: null, owner: "", taskId: job.taskId, pbiId: job.pbiId };
  const [unpushed] = await unpushedAmong(deps, context, repos, branch);

  return unpushed ? { repo: unpushed.repo, commit: unpushed.sha, ...heldCheckout(deps.repoCache) } : undefined;
}

// The repo is held from the checkout until its removal, which is after the lazy archive was read or given up: a refresh of a repo nobody holds may rewrite its clone under the worktree.
// `dispose` removes what is still there, for an archive nobody ever read or cancelled.
export function heldCheckout(cache: AgentDeps["repoCache"]): Pick<PinnedSource, "checkout" | "dispose"> {
  const held = new Map<string, RepoRef>();
  const remove = async (repo: RepoRef, path: string) => {
    try {
      await cache.removeCheckout(repo, path);
    } finally {
      if (held.delete(path)) {
        cache.release([repo]);
      }
    }
  };

  return {
    checkout: {
      checkoutCommit: async (repo: RepoRef, commit: string, path: string) => {
        await cache.acquire([repo]);
        held.set(path, repo);

        try {
          await cache.checkoutCommit(repo, commit, path);
        } catch (error) {
          held.delete(path);
          cache.release([repo]);
          throw error;
        }
      },
      removeCheckout: remove,
    },
    dispose: async () => {
      for (const [path, repo] of [...held]) {
        await remove(repo, path).catch((error) => console.warn(`the pinned checkout ${path} was not removed:`, error));
      }
    },
  };
}

/** pinnedSourceOf for the runner: a task that cannot be read (the database, a clone) runs without a pin, as before. */
export async function pinnedSourceOrNone(deps: AgentDeps, job: AgentRunJob): Promise<PinnedSource | undefined> {
  try {
    return await pinnedSourceOf(deps, job);
  } catch (error) {
    console.warn(`the pinned source of task ${job.taskId} was not read:`, error);

    return undefined;
  }
}
