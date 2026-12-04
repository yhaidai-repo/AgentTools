import type { workItem } from "@powerloom/db";
import { commitRunOutputs } from "../outputs/commitRunOutputs";
import type { WorkBranchPlace } from "./models/WorkBranchPlace";

type PbiRow = typeof workItem.$inferSelect;

// The branch a PBI is planned and built on: the one stored on it, so a parent chain or title that changes later never moves the work and
// a branch someone set is the one the next run opens. At first use PowerLoom names it (`<type>/<id>-<short-description>`, a child item's
// being the top of its parents' unless a person gave it one of its own) and stores it, with the branch it starts from. Always read through PowerLoom, never from the loaded row:
// the read takes the lock a branch change takes, so a run that starts while someone sets the branch either reads the new branch or makes
// the change wait for it.
export async function pbiWorkPlace(deps: { powerloomUrl: string }, pbi: PbiRow, fetcher?: typeof fetch): Promise<WorkBranchPlace> {
  const committed = await commitRunOutputs(deps.powerloomUrl, 0, null, [{ kind: "work-branch", payload: { adoId: pbi.adoId } }], fetcher);
  const answer = committed.results[0] as Partial<WorkBranchPlace> & { branch: string };

  return { branch: answer.branch, base: answer.base ?? null, baseQuestion: answer.baseQuestion ?? null, pullRequests: answer.pullRequests ?? [] };
}
