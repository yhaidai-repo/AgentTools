import type { RepoCache } from "@agenttools/runtime";
import { repoSourceBranch } from "../docsRepos";
import type { CatalogRepoRef } from "../repos/agentRepos";
import type { WorkTarget } from "./models/WorkTarget";

const DEVELOPMENT = "development";
const MAIN = "main";

type BaseDeps = { docsRoot: string; repoCache: Pick<RepoCache, "remoteHasBranch"> };

// The branch a work branch starts from (the powerloom-create-branch skill's Base rule; KI-024): the PBI's base when it says one (steps 1–3,
// WorkBases in PowerLoom.Domain), else the repo's base (steps 4–5). One resolver for planning, implementation and review.
export async function workBaseBranch(deps: BaseDeps, target: WorkTarget, repo: CatalogRepoRef): Promise<string> {
  const said = target.kind === "pbi" ? target.base : null;

  return said ?? repoBaseBranch(deps, repo);
}

// Steps 4–5: `source_branch:` in the vault project's `<key>-index` that names the repo, else `development` when the remote has it, else `main`.
export async function repoBaseBranch(deps: BaseDeps, repo: CatalogRepoRef): Promise<string> {
  const sourceBranch = await repoSourceBranch(deps.docsRoot, repo.catalogName ?? repo.name);

  if (sourceBranch) {
    return sourceBranch;
  }

  return (await deps.repoCache.remoteHasBranch(repo, DEVELOPMENT)) ? DEVELOPMENT : MAIN;
}
