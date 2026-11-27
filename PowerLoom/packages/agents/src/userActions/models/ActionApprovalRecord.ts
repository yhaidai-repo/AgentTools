import type { ActionApprovalMark } from "@powerloom/core";
import type { PermissionDecision } from "../../questions/models/PermissionDecision";

/** An approval question about one call, and where it stands. */
export interface ActionApprovalRecord {
  questionId: string;
  decision: PermissionDecision;
  /** The answer was acted on already: an approval allows one call. */
  isUsed: boolean;
  mark: ActionApprovalMark;
}
