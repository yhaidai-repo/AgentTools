import { userActionToolName, type UserAction } from "@powerloom/core";
import type { ActionApprovalRecord } from "../models/ActionApprovalRecord";

/** What a task's next run is told about the calls a person decided on: an approved one still to make, with its input, and a
 *  rejected one. A decision about other code than the action's now is left out. Empty without any. */
export function actionApprovalsBlock(records: ActionApprovalRecord[], actions: UserAction[]): string {
  const isCurrent = ({ mark }: ActionApprovalRecord) => actions.some((action) => action.name === mark.action && action.buildKey === mark.buildKey);
  const lines = records.filter((record) => record.decision !== "open" && !record.isUsed && isCurrent(record)).map(decidedLine);

  return lines.length > 0 ? ["<action-approvals>", ...lines, "</action-approvals>"].join("\n") : "";
}

function decidedLine({ questionId, decision, mark }: ActionApprovalRecord): string {
  const tool = userActionToolName(mark.action);
  const input = JSON.stringify(mark.input);

  return decision === "approved"
    ? `${questionId}: a person approved your call of ${tool}. Call it once with exactly this input: ${input}`
    : `${questionId}: a person rejected your call of ${tool} with this input, so it doesn't run: ${input}`;
}
