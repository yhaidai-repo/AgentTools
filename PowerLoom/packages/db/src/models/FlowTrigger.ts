// The sync events a flow can name as its trigger (`flow.trigger`): new or reopened bugs (one batch per parent PBI), a new PBI (once per
// PBI as it comes into scope: a new assigned ADO Task, a mail import or a new PBI; `ado.newTask` was folded into it on 2026-11-11), a
// pull request newly listed for the user, new comments of other reviewers on a reviewed PR. The backend's FlowTriggers spells the same words.
export const FLOW_TRIGGERS = ["ado.newBug", "ado.newPbi", "pr.assigned", "pr.newComment"] as const;

export type FlowTrigger = typeof FLOW_TRIGGERS[number];

/** A recorded event can still carry the trigger that was folded into `ado.newPbi`: executions it started keep it as history. */
export type RecordedFlowTrigger = FlowTrigger | "ado.newTask";
