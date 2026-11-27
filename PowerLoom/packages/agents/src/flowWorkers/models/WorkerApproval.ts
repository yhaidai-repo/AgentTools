import type { PermissionDecision } from "../../questions/models/PermissionDecision";

// The user's approval question about one worker, for one node of one flow execution, and where it stands.
export interface WorkerApproval {
  workerId: string;
  questionId: string;
  decision: PermissionDecision;
}
