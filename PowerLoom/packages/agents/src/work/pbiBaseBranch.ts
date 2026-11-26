import { latestBuild } from "@powerloom/core";
import { workItem, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { AgentDeps } from "../models/AgentDeps";
import type { CatalogRepoRef } from "../repos/agentRepos";
import { repoBaseBranch } from "./repoBaseBranch";

// The branch a PBI's work branch was cut from, as a review compares with it: the latest build's base, else the base stored on the PBI
// (a hot-fix's answered base, WorkBases), else the repo's base (repoBaseBranch).
export async function pbiBaseBranch(deps: Pick<AgentDeps, "db" | "docsRoot" | "repoCache">, adoId: number, repo: CatalogRepoRef): Promise<string> {
  const build = await latestBuild(deps.db, adoId);

  return build?.build.baseBranch || (await storedBaseBranch(deps.db, adoId)) || repoBaseBranch(deps, repo);
}

async function storedBaseBranch(db: PowerLoomDb, adoId: number): Promise<string | null> {
  const [pbi] = await db.select({ workBaseBranch: workItem.workBaseBranch }).from(workItem).where(eq(workItem.adoId, adoId));

  return pbi?.workBaseBranch || null;
}
