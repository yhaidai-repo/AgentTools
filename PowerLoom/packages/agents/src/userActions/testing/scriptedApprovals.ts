import { dbAnswering } from "../../toolset/catalog/standIns";

/** A stand-in database whose approval question query answers with what `rows` gives then, the one for a task's open
 *  questions with `openIds`, and every other query with nothing. */
export function scriptedApprovals(rows: () => unknown[], openIds: string[] = []): any {
  const answer = { from: () => ({ where: () => ({ orderBy: async () => rows() }) }) };
  const open = { from: () => ({ where: async () => openIds.map((openApprovalId) => ({ openApprovalId })) }) };

  return new Proxy(dbAnswering([]), {
    get: (target, key) => {
      if (key === "selectDistinctOn") {
        return () => answer;
      }

      return key === "select" ? (selection?: object) => (selection && "openApprovalId" in selection ? open : target[key](selection)) : target[key];
    },
  });
}
