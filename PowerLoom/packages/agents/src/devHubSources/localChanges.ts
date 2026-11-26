import type { ResolvedRef } from "@agenttools/runtime";
import { localItem } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { AgentDeps } from "../models/AgentDeps";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import { readBranchSource } from "../pcCheckouts/branchSource";
import type { BranchSource } from "../pcCheckouts/models/BranchSource";
import { taskPcCheckout } from "../pcCheckouts/taskPcCheckout";
import type { CatalogRepoRef } from "../repos/agentRepos";
import type { LocalChanges } from "./models/LocalChanges";
import type { PcCheckoutBuild } from "./models/PcCheckoutBuild";
import type { UnpushedBranch } from "./models/UnpushedBranch";
import { baseBranchOf } from "./unpushedBranches";

// What the repo tools' label says of a branch only the runner's clone has (GitRefReader).
const NOT_PUSHED = "local, not pushed";

type RepoChange = { branch: UnpushedBranch | null; checkout: PcCheckoutBuild | null; notes: string[] };

/** With Read PC checkouts ticked: of these repos (held by the caller), the ones whose copy of `branch` DevHub must be sent, read as a review reads it (readBranchSource).
 *  PowerLoom's copy is sent when it is not pushed or its worktree has uncommitted edits (then the snapshot commit). A PC checkout that wins is named for DevHub to build
 *  as it is (its edits stay in its folder, no snapshot is made), and nothing is sent for it; neither is a pushed branch without edits. One repo at a time, since a
 *  snapshot takes the worktree's lease. */
export async function localChangesAmong(deps: AgentDeps, context: OutsideAccessContext, repos: CatalogRepoRef[], branch: string, pcCheckout: string | null): Promise<LocalChanges> {
  const changes: RepoChange[] = [];

  for (const repo of repos) {
    changes.push(await changeIn(deps, context, repo, branch, pcCheckout));
  }

  return {
    branches: changes.flatMap((change) => (change.branch ? [change.branch] : [])),
    checkouts: changes.flatMap((change) => (change.checkout ? [change.checkout] : [])),
    notes: changes.flatMap((change) => change.notes),
  };
}

async function changeIn(deps: AgentDeps, context: OutsideAccessContext, repo: CatalogRepoRef, branch: string, pcCheckout: string | null): Promise<RepoChange> {
  const runner = await deps.repoCache.refs.resolve(repo.name, branch).catch(() => null);
  const source = await readBranchSource(deps, { repo, branch, pcCheckout, owner: context.owner }, runner, "asIs");

  if (source?.kind === "pc" && pcCheckout !== null) {
    return builtFromPc(repo, branch, pcCheckout, source.notes);
  }

  if (source === null || !isSentToDevHub(source, runner)) {
    return { branch: null, checkout: null, notes: source?.notes ?? [] };
  }

  return { branch: { repo, branch, sha: source.commit, base: await baseBranchOf(deps, context, repo) }, checkout: null, notes: source.notes };
}

function builtFromPc(repo: CatalogRepoRef, branch: string, pcCheckout: string, notes: string[]): RepoChange {
  const name = repo.catalogName ?? repo.name;
  const built = `DevHub builds ${branch} of ${name} from the PC checkout ${pcCheckout} as it is, uncommitted edits included.`;

  return { branch: null, checkout: { repo: name, hostPath: pcCheckout }, notes: [...notes, built] };
}

function isSentToDevHub(source: BranchSource, runner: ResolvedRef | null): boolean {
  return source.kind === "runner" && (runner?.note === NOT_PUSHED || source.commit !== runner?.commit);
}

/** The PC checkout the run's task names, or null (no task, or none named). */
export async function taskPcCheckoutOf(deps: AgentDeps, context: OutsideAccessContext): Promise<string | null> {
  if (context.taskId === null) {
    return null;
  }

  const [task] = await deps.db.select({ data: localItem.data }).from(localItem).where(eq(localItem.id, context.taskId));

  return task ? taskPcCheckout(task) : null;
}
