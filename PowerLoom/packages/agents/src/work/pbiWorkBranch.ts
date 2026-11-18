import { rootPbiId } from "@powerloom/core";
import type { workItem, PowerLoomDb } from "@powerloom/db";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import { pbiBranch } from "./workTarget";

type PbiRow = typeof workItem.$inferSelect;

// The branch a PBI is planned and built on: the one stored at its first use, so a parent chain that changes later never
// moves the work; at first use, the branch of the top of its parents, stored then.
export async function pbiWorkBranch(deps: { db: PowerLoomDb; powerloomUrl: string }, pbi: PbiRow, fetcher?: typeof fetch): Promise<string> {
  if (pbi.workBranch) {
    return pbi.workBranch;
  }

  return storeWorkBranch(deps.powerloomUrl, pbi.adoId, pbiBranch(await rootPbiId(deps.db, pbi.adoId)), fetcher);
}

// Two first runs may race: PowerLoom stores only the first, and answers both with the one that won.
async function storeWorkBranch(powerloomUrl: string, adoId: number, derived: string, fetcher?: typeof fetch): Promise<string> {
  const committed = await commitRunOutputs(powerloomUrl, 0, null, [{ kind: "work-branch", payload: { adoId, branch: derived } }], fetcher);

  return (committed.results[0] as { branch: string }).branch;
}
