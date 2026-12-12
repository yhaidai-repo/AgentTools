import type { RepoRefReader } from "@agenttools/runtime";
import type { RepoAccess } from "../models/RepoAccess";
import type { TaskContext } from "../models/TaskContext";
import { locatePcCheckout } from "../pcCheckouts/locatePcCheckout";
import { readPcCheckoutsGranted } from "../pcCheckouts/readPcCheckoutsGrant";

/** The ref reader of one run's repo tools. With Read PC checkouts ticked and a checkout of the person's PC named by the task, a branch only that checkout has is
 *  fetched from it (read-only) on demand; otherwise the cache's shared reader, which never looks at a PC checkout. */
export function runRefReader(context: TaskContext, access: RepoAccess, pcCheckout: string | null | undefined): RepoRefReader {
  const { deps, agent } = context;

  if (!pcCheckout || !readPcCheckoutsGranted(agent)) {
    return deps.repoCache.refs;
  }

  return deps.repoCache.refsWith({ pcBranch: (repo, branch) => pcBranchCommit(context, access, pcCheckout, repo, branch) });
}

// A checkout of another repo, a branch it lacks or a checkout that can't be read all mean "not there": the reader goes on to the remote.
async function pcBranchCommit(context: TaskContext, access: RepoAccess, pcCheckout: string, repoName: string, branch: string): Promise<string | null> {
  const repo = access.repos.find((one) => one.name === repoName);
  const { checkout } = await locatePcCheckout(pcCheckout, context.deps.pcCheckouts ?? null);

  if (!repo || !checkout) {
    return null;
  }

  return context.deps.repoCache.snapshots.fetchPcBranch(repo, checkout.commonDir, branch).catch(() => null);
}
