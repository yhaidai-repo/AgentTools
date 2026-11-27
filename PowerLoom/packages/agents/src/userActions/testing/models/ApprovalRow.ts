import type { ActionApprovalMark } from "@powerloom/core";

/** A row of the approval question query. */
export interface ApprovalRow {
  questionId: string;
  status: string;
  answeredBy: string | null;
  choice: string | null;
  isUsed: boolean;
  mark: ActionApprovalMark;
}
