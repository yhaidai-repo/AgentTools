import type { RepoCache, RepoRef } from "@agenttools/runtime";
import type { SandboxAccess } from "../sandbox/models/SandboxAccess";
import { canStillBeTried, importLeftoverRun } from "./importLeftoverRun";
import type { LeftoverRunCache } from "./models/LeftoverRunCache";

/** Before a run opens a branch: an earlier run of that branch whose commits were not taken (its hand-over failed, or the runner stopped) is settled first, through a
 *  throwaway sandbox like the runner's start does. The new run starts from the branch's tip; commits still in the earlier run's git dir would be left
 *  behind it, and could no longer be taken once the new run moved the branch. A run that cannot be settled (no sandbox service, a refused bundle, parked
 *  after too many tries) stays as it is and does not stop the new run. Returns the lines for the log. */
export async function settleEarlierRuns(cache: LeftoverRunCache & Pick<RepoCache, "runRepoRecords">, access: SandboxAccess | null, repo: RepoRef, branch: string, runId: string): Promise<string[]> {
  const records = (await cache.runRepoRecords()).filter((record) => record.repo === repo.name && record.branch === branch && record.runId !== runId && canStillBeTried(record));
  const lines: string[] = [];

  for (const record of records) {
    lines.push(await importLeftoverRun(cache, access, record));
  }

  return lines;
}
